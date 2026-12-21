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
  validateTelegramTarget(config);
  const url = new URL(config.appUrl);
  assert.ok(url.protocol === 'https:' && !url.username && !url.password, 'App link must be public HTTPS');
  // Invalid time zones must fail before recording a marker or sending a message.
  new Intl.DateTimeFormat('en', { timeZone: config.timeZone }).format(new Date());
}

function validateTelegramTarget(config) {
  assert.ok(typeof config.botToken === 'string' && /^\d+:[A-Za-z0-9_-]+$/.test(config.botToken), 'Invalid or missing TELEGRAM_BOT_TOKEN');
  assert.ok(typeof config.chatId === 'string' && /^(?:-?\d+|@[A-Za-z0-9_]+)$/.test(config.chatId), 'Invalid or missing TELEGRAM_CHAT_ID');
}

class TelegramError extends Error {
  constructor(message, retryable = false) {
    super(message);
    this.retryable = retryable;
  }
}

function telegramReason(result, status) {
  // Classify known errors; never echo Telegram descriptions, which can contain secrets/data.
  const description = typeof result?.description === 'string' ? result.description.toLowerCase() : '';
  if (status === 401 || result?.error_code === 401) return 'Unauthorized: check TELEGRAM_BOT_TOKEN.';
  if (status === 429 || result?.error_code === 429) {
    const seconds = result?.parameters?.retry_after;
    return 'Rate limited.' + (Number.isSafeInteger(seconds) && seconds > 0 ? ' retry_after=' + seconds + ' seconds.' : '');
  }
  if (description.includes('chat not found')) return 'Chat not found: check TELEGRAM_CHAT_ID and whether the bot can access that channel.';
  if (/not enough rights|chat_write_forbidden|not a member|kicked|blocked|forbidden/.test(description)) {
    return 'Access denied: check channel membership and the bot administrator Post Messages permission.';
  }
  if (/button.*url|url.*invalid/.test(description)) return 'Invalid button URL: check TELEGRAM_APP_URL.';
  if (/message.*too long/.test(description)) return 'Message too long: check config/telegram.json.';
  if (/message.*empty/.test(description)) return 'Empty message: check config/telegram.json.';
  return 'Telegram rejected the request; unrecognized response details withheld.';
}

async function telegramRequest(method, parameters, config, fetcher) {
  let response;
  try {
    response = await fetcher('https://api.telegram.org/bot' + config.botToken + '/' + method, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parameters),
    });
  } catch (error) {
    const reason = ['TimeoutError', 'AbortError'].includes(error?.name) ? 'request timed out' : 'network request failed';
    throw new TelegramError('Telegram ' + method + ': ' + reason + '; delivery cannot be inferred.', true);
  }
  let result;
  try { result = await response.json(); }
  catch { throw new TelegramError('Telegram ' + method + ': HTTP ' + response.status + ', invalid JSON response.', response.status >= 500 && response.status <= 599); }
  if (response.status !== 200 || result?.ok !== true) {
    const code = Number.isSafeInteger(result?.error_code) ? ', error_code=' + result.error_code : '';
    throw new TelegramError('Telegram ' + method + ': HTTP ' + response.status + code + '. ' + telegramReason(result, response.status),
      response.status >= 500 && response.status <= 599);
  }
  return result.result;
}

async function telegramRead(method, parameters, config, fetcher, pause) {
  assert.ok(['getMe', 'getChat', 'getChatMember'].includes(method), 'Only read-only Telegram methods may be retried');
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await telegramRequest(method, parameters, config, fetcher); }
    catch (error) {
      if (!(error instanceof TelegramError) || !error.retryable || attempt === 2) throw error;
      await pause(1000 * (2 ** attempt));
    }
  }
}

export async function checkTelegramAccess(config, fetcher = globalThis.fetch, pause = sleep) {
  validateTelegramTarget(config);
  const bot = await telegramRead('getMe', {}, config, fetcher, pause);
  assert.ok(Number.isSafeInteger(bot?.id) && bot.is_bot === true, 'Telegram getMe returned invalid bot identity');
  const chat = await telegramRead('getChat', { chat_id: config.chatId }, config, fetcher, pause);
  assert.ok(Number.isSafeInteger(chat?.id) && chat.type === 'channel', 'TELEGRAM_CHAT_ID must identify a channel, not the bot or a private chat');
  const member = await telegramRead('getChatMember', { chat_id: config.chatId, user_id: bot.id }, config, fetcher, pause);
  assert.ok(member?.user?.id === bot.id && member.status === 'administrator' && member.can_post_messages === true,
    'Telegram bot must be a channel administrator with Post Messages enabled');
  return { botUsername: typeof bot.username === 'string' && /^[A-Za-z0-9_]+$/.test(bot.username) ? bot.username : null,
    chatType: 'channel', canPostMessages: true };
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
  if (message.schemaVersion === 2) return renderTelegramAnnouncement(message, [story], story.date);
  const values = { languageName: clean(story.name), date: story.date, title: clean(story.value.title) };
  // Replace once via a callback: substituted content is not another template or replacement syntax.
  const text = message.messageTemplate.replace(/\{(languageName|date|title)\}/g, (_, key) => values[key]);
  assert.ok(text.trim() && text.length <= 4096, 'Rendered Telegram message must contain 1–4096 characters');
  return { text, buttonLabel: message.buttonLabel };
}

export function renderTelegramAnnouncement(message, stories, date) {
  validateTelegramMessage(message);
  calendarDate(date);
  assert.ok(stories.length > 0 && stories.every(story => story.date === date),
    'Daily announcement must contain only stories for its date');
  let text;
  if (message.schemaVersion === 1) {
    // Transitional support for existing custom single-edition templates, still one send.
    text = stories.map(story => renderTelegramMessage(message, story).text).join('\n\n');
  } else {
    const codes = stories.map(story => {
      languageCode(story.value.language);
      return story.value.language.toUpperCase();
    });
    const values = { date, languages: [...new Set(codes)].sort().join(', ') };
    text = message.messageTemplate.replace(/\{(date|languages)\}/g, (_, key) => values[key]);
  }
  assert.ok(text.trim() && text.length <= 4096, 'Rendered Telegram message must contain 1–4096 characters');
  return { text, buttonLabel: message.buttonLabel };
}

async function send(story, message, config, fetcher, test = false) {
  // No parse_mode: titles and language names are plain content, never Telegram markup.
  try {
    const result = await telegramRequest('sendMessage', { chat_id: config.chatId, text: message.text,
      reply_markup: { inline_keyboard: [[{ text: message.buttonLabel, url: config.appUrl }]] } }, config, fetcher);
    if (!Number.isInteger(result?.message_id)) throw new TelegramError('Telegram sendMessage: invalid confirmation response.');
    return result.message_id;
  } catch (error) {
    // Never log a fetch exception: its URL may contain the bot token.
    throw new Error((test ? 'Telegram test delivery is unconfirmed; no story marker was created. ' :
      'Telegram delivery is unconfirmed for ' + story.id + '; marker retained. ') +
      (error instanceof TelegramError ? error.message + ' ' : '') +
      'Check the channel before manual recovery. Automatic retry is disabled.');
  }
}

export async function sendTelegramTest({ config, message, fetcher = globalThis.fetch, now = new Date() }) {
  validateTelegramTarget(config);
  const url = new URL(config.appUrl);
  assert.ok(url.protocol === 'https:' && !url.username && !url.password, 'App link must be public HTTPS');
  assert.ok(typeof config.timeZone === 'string' && config.timeZone.trim(), 'Missing TELEGRAM_TIME_ZONE');
  const date = localDate(now, config.timeZone);
  const rendered = renderTelegramMessage(message, {
    name: 'Diagnostic', date, value: { language: 'en', title: 'Telegram delivery test (not a story)' },
  });
  rendered.text = '[TEST — no story published]\n' + rendered.text;
  assert.ok(rendered.text.length <= 4096, 'Rendered Telegram test message exceeds 4096 characters');
  await checkTelegramAccess(config, fetcher);
  const messageId = await send({ id: 'diagnostic-test' }, rendered, config, fetcher, true);
  return { test: true, messageId };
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
  const dayKey = 'days/' + today;
  if (await markers.read(dayKey)) return { skipped: 'daily announcement already reserved', sent: [] };
  const stories = [];
  for (const language of snapshot.languages) {
    for (const date of language.dates) {
      const id = language.code + '/' + date;
      if (date !== today || existing.has(id)) continue;
      // Respect old per-edition claims during migration; never send today's content twice.
      if (await markers.read('stories/' + id)) {
        return { skipped: 'legacy announcement already reserved for this date', sent: [] };
      }
      stories.push({ id, date, name: language.name,
        value: await jsonFile(join(root, 'stories', language.code, date, 'story.json')) });
    }
  }
  if (!stories.length) return { skipped: 'no newly published unclaimed stories', sent: [] };
  const message = renderTelegramAnnouncement(snapshot.telegramMessage, stories, today);
  await published(stories, snapshot, { ...context, root }, config, fetcher, pause);
  // Retry transient read-only failures before claims; sending is still a single attempt.
  await checkTelegramAccess(config, fetcher, pause);
  if (!await markers.claim(dayKey, context.revision)) return { skipped: 'daily announcement claimed by another runner', sent: [] };
  const messageId = await send({ id: dayKey }, message, config, fetcher);
  console.log('Telegram daily announcement confirmed: ' + today + ', message_id=' + messageId);
  return { sent: [{ id: today, stories: stories.map(story => story.id), messageId }] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    assert.ok(args.length === 0 || (args.length === 1 && ['--check', '--send-test'].includes(args[0])),
      'Usage: node scripts/telegram-announcements.mjs [--check|--send-test]');
    if (args[0] === '--check') {
      console.log(JSON.stringify(await checkTelegramAccess({ botToken: process.env.TELEGRAM_BOT_TOKEN,
        chatId: process.env.TELEGRAM_CHAT_ID })));
    } else if (args[0] === '--send-test') {
      assert.ok(process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' && process.env.GITHUB_REF === 'refs/heads/main' &&
        process.env.TELEGRAM_SEND_TEST === 'true' && process.env.GITHUB_RUN_ATTEMPT === '1',
      'A test post requires an explicit first-attempt manual dispatch on main; rerunning a job will not resend it');
      console.log(JSON.stringify(await sendTelegramTest({
        config: { botToken: process.env.TELEGRAM_BOT_TOKEN, chatId: process.env.TELEGRAM_CHAT_ID,
          appUrl: process.env.TELEGRAM_APP_URL, timeZone: process.env.TELEGRAM_TIME_ZONE },
        message: await jsonFile(join(ROOT, 'config/telegram.json')),
      })));
    } else {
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
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
