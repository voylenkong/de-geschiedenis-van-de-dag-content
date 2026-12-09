import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { ROOT, scan, jsonFile } from './generate-manifest.mjs';
import { validateLanguage, calendarDate, languageCode, validateTelegramMessage } from './validate.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const clean = value => [...value.replace(/\s+/gu, ' ').trim()].slice(0, 250).join('');

export function eligibleRun(context) {
  return context.eventName === 'push' && context.ref === 'refs/heads/main' &&
    context.mode === 'normal' && context.deployResult === 'success';
}

function validateConfig(config) {
  for (const key of ['githubToken', 'botToken', 'chatId', 'appUrl', 'timeZone', 'repository']) {
    assert.ok(typeof config[key] === 'string' && config[key].trim(), 'Missing announcement setting: ' + key);
  }
  assert.match(config.repository, /^[\w.-]+\/[\w.-]+$/, 'Invalid repository');
  assert.ok(/^\d+:[A-Za-z0-9_-]+$/.test(config.botToken), 'Invalid bot token format');
  assert.ok(/^(?:-?\d+|@[A-Za-z0-9_]+)$/.test(config.chatId), 'Invalid chat ID');
  const url = new URL(config.appUrl);
  assert.ok(url.protocol === 'https:' && !url.username && !url.password, 'App link must be public HTTPS');
  // Invalid time zones must fail before recording a marker or sending a message.
  new Intl.DateTimeFormat('en', { timeZone: config.timeZone }).format(new Date());
}

export function localDate(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now);
  const part = name => parts.find(value => value.type === name).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

// Lightweight tags are atomic, durable claims, independent of expiring Actions caches.
// Their existence means "do not send again", not proof of confirmed delivery.
export function markerStore(config, fetcher) {
  const prefix = 'tags/telegram-announcements/' + hash(config.chatId);
  const api = 'https://api.github.com/repos/' + config.repository;
  async function request(path, method = 'GET', body) {
    let response;
    try {
      response = await fetcher(api + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + config.githubToken,
          'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch { throw new Error('GitHub marker request failed; no Telegram send was attempted.'); }
    return response;
  }
  const ref = key => prefix + '/' + key;
  async function read(key) {
    const response = await request('/git/ref/' + ref(key));
    if (response.status === 404) return null;
    assert.equal(response.status, 200, 'Cannot read announcement marker: HTTP ' + response.status);
    const value = await response.json();
    assert.ok(value.ref === 'refs/' + ref(key) && value.object?.type === 'commit' && sha(value.object.sha),
      'Invalid announcement marker; refusing to send');
    return value.object.sha;
  }
  async function claim(key, revision) {
    assert.ok(sha(revision), 'Invalid marker revision');
    const response = await request('/git/refs', 'POST', { ref: 'refs/' + ref(key), sha: revision });
    if (response.status === 201) return true;
    // Another runner may have claimed this edition after our GET. Never resend it.
    if (response.status === 422 && await read(key)) return false;
    throw new Error('Cannot reserve announcement marker: HTTP ' + response.status);
  }
  return { read, claim };
}

export function baselineEditions(root, revision) {
  assert.ok(sha(revision), 'Invalid baseline revision');
  const paths = git(root, ['ls-tree', '-r', '--name-only', revision, '--', 'stories/']).split('\n');
  const active = new Set();
  for (const path of paths) {
    const match = /^stories\/([a-z]{2})\/language\.json$/.exec(path);
    if (!match) continue;
    const value = JSON.parse(git(root, ['show', revision + ':' + path]).replace(/^\uFEFF/, ''));
    validateLanguage(value, match[1]);
    if (value.enabled) active.add(match[1]);
  }
  return new Set(paths.flatMap(path => {
    const match = /^stories\/([a-z]{2})\/(\d{4}-\d{2}-\d{2})\/story\.json$/.exec(path);
    if (!match || !active.has(match[1])) return [];
    languageCode(match[1]); calendarDate(match[2]);
    return [match[1] + '/' + match[2]];
  }));
}

async function published(stories, snapshot, context, config, fetcher, pause) {
  const base = new URL(context.pageUrl);
  assert.ok(base.protocol === 'https:' && !base.username && !base.password && !base.search && !base.hash,
    'Invalid Pages deployment URL');
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const expected = { schemaVersion: 1, generatedAt: context.generatedAt, languages: snapshot.languages };
  const files = [];
  for (const story of stories) {
    const directory = 'stories/' + story.id + '/';
    files.push({ path: directory + 'story.json', bytes: await readFile(join(context.root, directory, 'story.json')) });
    files.push({ path: directory + story.value.image, bytes: await readFile(join(context.root, directory, story.value.image)) });
  }
  // Retry only read-only Pages requests while the exact deployment reaches the CDN.
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const get = path => fetcher(new URL(path, base).href,
        { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
      const response = await get('manifest.json');
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), expected);
      for (const file of files) {
        const response = await get(file.path);
        assert.equal(response.status, 200);
        assert.equal(hash(Buffer.from(await response.arrayBuffer())), hash(file.bytes));
      }
      return;
    } catch {
      if (attempt === 11) throw new Error('Deployed stories are not yet verified on Pages; no announcement markers were reserved.');
      await pause(10000);
    }
  }
}

export function renderTelegramMessage(message, story) {
  validateTelegramMessage(message);
  const values = { languageName: clean(story.name), date: story.date, title: clean(story.value.title) };
  // Replace once via a callback: substituted content is not another template or replacement syntax.
  const text = message.messageTemplate.replace(/\{(languageName|date|title)\}/g, (_, key) => values[key]);
  assert.ok(text.trim() && text.length <= 4096, 'Rendered Telegram message must contain 1–4096 characters');
  return { text, buttonLabel: message.buttonLabel };
}

async function send(story, message, config, fetcher) {
  // No parse_mode: titles and language names are plain content, never Telegram markup.
  try {
    const response = await fetcher('https://api.telegram.org/bot' + config.botToken + '/sendMessage', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: config.chatId, text: message.text,
        reply_markup: { inline_keyboard: [[{ text: message.buttonLabel, url: config.appUrl }]] } }),
    });
    const result = await response.json();
    if (response.status !== 200 || result.ok !== true || !Number.isInteger(result.result?.message_id)) {
      throw new Error('Unconfirmed Telegram response');
    }
    return result.result.message_id;
  } catch {
    // Never log a fetch exception: its URL may contain the bot token.
    throw new Error('Telegram delivery is unconfirmed for ' + story.id +
      '; marker retained. Check the channel and run logs before manual recovery. Automatic retry is disabled.');
  }
}

export async function announceStories({ root = ROOT, context, config, fetcher = globalThis.fetch,
  pause = sleep, now = new Date() }) {
  if (!eligibleRun(context)) return { skipped: 'not a normal successful main push', sent: [] };
  validateConfig(config);
  assert.ok(sha(context.revision) && sha(context.before), 'Missing push revision or previous revision');
  assert.equal(git(root, ['rev-parse', 'HEAD']), context.revision, 'Checkout must match deployed revision');
  assert.ok(typeof context.generatedAt === 'string' && Number.isFinite(Date.parse(context.generatedAt)),
    'Missing deployed generation time');
  const snapshot = await scan(root);
  const markers = markerStore(config, fetcher);
  let baseline = await markers.read('baseline');
  if (!baseline) {
    await markers.claim('baseline', context.revision);
    // Re-read to handle simultaneous first runs without inventing a baseline.
    baseline = await markers.read('baseline');
    assert.ok(baseline, 'Baseline was not persisted');
  }
  const existing = baselineEditions(root, baseline);
  if (baseline === context.revision) return { skipped: 'existing archive baselined; no backlog announcements', sent: [] };
  const changes = git(root, ['diff', '--name-only', context.before, context.revision, '--', 'stories/']);
  if (!changes) return { skipped: 'no story or language changes', sent: [] };
  const today = localDate(now, config.timeZone);
  const stories = [];
  for (const language of snapshot.languages) {
    for (const date of language.dates) {
      const id = language.code + '/' + date;
      if (date > today || existing.has(id) || await markers.read('stories/' + id)) continue;
      stories.push({ id, date, name: language.name,
        value: await jsonFile(join(root, 'stories', language.code, date, 'story.json')) });
    }
  }
  if (!stories.length) return { skipped: 'no newly published unclaimed stories', sent: [] };
  // Validate every rendered message before reserving any edition, even in a batch.
  const messages = new Map(stories.map(story => [story.id, renderTelegramMessage(snapshot.telegramMessage, story)]));
  await published(stories, snapshot, { ...context, root }, config, fetcher, pause);
  const sent = [];
  for (const story of stories) {
    if (sent.length) await pause(1100);
    if (!await markers.claim('stories/' + story.id, context.revision)) continue;
    const messageId = await send(story, messages.get(story.id), config, fetcher);
    console.log('Telegram announcement confirmed: ' + story.id + ', message_id=' + messageId);
    sent.push({ id: story.id, messageId });
  }
  return { sent };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const result = await announceStories({
      context: { eventName: process.env.GITHUB_EVENT_NAME, ref: process.env.GITHUB_REF,
        mode: process.env.ACCEPTANCE_CHECK, deployResult: process.env.DEPLOYMENT_RESULT,
        revision: process.env.GITHUB_SHA, before: event.before,
        pageUrl: process.env.PAGES_URL, generatedAt: process.env.PUBLISHED_GENERATED_AT },
      config: { repository: process.env.GITHUB_REPOSITORY, githubToken: process.env.GH_TOKEN,
        botToken: process.env.TELEGRAM_BOT_TOKEN, chatId: process.env.TELEGRAM_CHAT_ID,
        appUrl: process.env.TELEGRAM_APP_URL, timeZone: process.env.TELEGRAM_TIME_ZONE },
    });
    console.log(JSON.stringify(result));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
