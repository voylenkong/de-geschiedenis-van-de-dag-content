import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { seed, addStory, writeJson, telegramMessage } from './fixtures.mjs';
import { build, jsonFile } from '../scripts/generate-manifest.mjs';
import { announceStories, localDate, renderTelegramMessage, renderTelegramAnnouncement, checkTelegramAccess, sendTelegramTest } from '../scripts/telegram-announcements.mjs';
import { validateTelegramMessage } from '../scripts/validate.mjs';

const config = { repository: 'example/content', githubToken: 'example-github-token',
  botToken: '123:example_bot_token', chatId: '@example_channel',
  appUrl: 'https://t.me/example_bot/app', timeZone: 'Europe/Amsterdam' };
const generatedAt = '2026-12-09T12:00:00.000Z';
const runGit = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.com' } }).trim();
// Isolated synthetic Git history; no project branch, hooks, remote or credentials are used.
function commit(root, parent) {
  runGit(root, ['add', '--', 'config', 'stories']);
  const tree = runGit(root, ['write-tree']);
  const revision = runGit(root, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'Synthetic fixture']);
  runGit(root, ['update-ref', 'HEAD', revision]);
  return revision;
}
const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { 'Content-Type': 'application/json' },
});

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'history-telegram-test-'));
  const child = relative(resolve(tmpdir()), resolve(root));
  assert.ok(child.startsWith('history-telegram-test-') && !/[\\/]/.test(child));
  t.after(() => rm(root, { recursive: true, force: true }));
  await seed(root);
  runGit(root, ['init', '-q']);
  const baseline = commit(root);
  const state = { refs: new Map(), messages: [], calls: [], claimFailure: false,
    telegramFailure: false, telegramReject: false, recordFailure: false, stale: false, race: false };
  const context = { eventName: 'push', ref: 'refs/heads/main', mode: 'normal', deployResult: 'success',
    revision: baseline, before: baseline, pageUrl: 'https://example.github.io/content/', generatedAt };
  const fetcher = async (input, options = {}) => {
    const url = new URL(input);
    state.calls.push({ host: url.host, path: url.pathname, method: options.method || 'GET' });
    if (url.host === 'api.github.com') {
      assert.equal(options.headers.Authorization, 'Bearer ' + config.githubToken);
      if (url.pathname.includes('/git/ref/')) {
        const key = 'refs/' + url.pathname.split('/git/ref/')[1];
        const revision = state.refs.get(key);
        return revision ? json({ ref: key, object: { type: 'commit', sha: revision } }) : json({}, 404);
      }
      assert.equal(url.pathname, '/repos/example/content/git/refs');
      const { ref, sha } = JSON.parse(options.body);
      if (state.recordFailure) { state.refs.set(ref, sha); throw new Error('lost marker response'); }
      if (state.claimFailure && ref.includes('/days/')) return json({}, 403);
      if (state.race && ref.includes('/days/')) { state.refs.set(ref, sha); return json({}, 422); }
      if (state.refs.has(ref)) return json({}, 422);
      state.refs.set(ref, sha);
      return json({ ref }, 201);
    }
    if (url.host === 'api.telegram.org') {
      const method = url.pathname.split('/').at(-1);
      if (state.preflightTransport?.method === method && state.preflightTransport.remaining-- > 0) {
        const error = new Error('network failure at ' + input);
        if (state.preflightTransport.timeout) error.name = 'TimeoutError';
        throw error;
      }
      if (state.preflightFailure?.method === method) return json(state.preflightFailure.body, state.preflightFailure.status);
      if (method === 'getMe') return json({ ok: true, result: { id: 123, is_bot: true, username: 'example_bot' } });
      if (method === 'getChat') return json({ ok: true, result: { id: -100123, type: 'channel' } });
      if (method === 'getChatMember') return json({ ok: true,
        result: { user: { id: 123 }, status: 'administrator', can_post_messages: true } });
      assert.equal(method, 'sendMessage');
      // A claim must be durable before any attempt to send.
      assert.ok([...state.refs.keys()].some(key => key.includes('/days/')));
      const payload = JSON.parse(options.body);
      state.messages.push(payload);
      if (state.telegramFailure || state.telegramFailureIndex === state.messages.length) {
        throw new Error('failure at ' + input); // Includes dummy token; must be redacted.
      }
      if (state.telegramReject) return json({ ok: false, description: 'rejected ' + config.botToken }, 429);
      return json({ ok: true, result: { message_id: state.messages.length } });
    }
    assert.equal(url.origin, 'https://example.github.io');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    assert.ok(url.pathname.startsWith('/content/'), 'Pages repository prefix must be preserved');
    if (state.stale) return json({}, 404);
    if (state.wrongGeneration && url.pathname.endsWith('/manifest.json')) {
      const manifest = await jsonFile(join(root, 'dist/manifest.json'));
      return json({ ...manifest, generatedAt: '2026-12-08T12:00:00.000Z' });
    }
    if (state.wrongBytes && url.pathname.endsWith(state.wrongBytes)) return new Response('stale asset');
    return new Response(await readFile(join(root, 'dist', url.pathname.slice('/content/'.length))));
  };
  const invoke = (overrides = {}) => announceStories({ root, context, config, fetcher,
    pause: async () => {}, now: new Date('2026-12-09T12:00:00Z'), ...overrides });
  await invoke(); // First activation establishes the archive baseline without any messages.
  async function publish(mutator = async () => addStory(root, 'en', '2026-12-09')) {
    context.before = context.revision;
    await mutator();
    context.revision = commit(root, context.before);
    await build(root);
    const manifest = await jsonFile(join(root, 'dist/manifest.json'));
    manifest.generatedAt = generatedAt;
    await writeJson(join(root, 'dist/manifest.json'), manifest);
  }
  return { root, state, context, invoke, publish };
}

test('first activation baselines the archive without Pages requests or Telegram posts', async t => {
  const { state, invoke } = await setup(t);
  const result = await invoke();
  assert.match(result.skipped, /baselined/);
  assert.equal(state.refs.size, 1);
  assert.equal(state.messages.length, 0);
  assert.ok(state.calls.every(call => call.host === 'api.github.com'));
});

test('new deployed edition posts once and a fresh invocation on a rerun does not duplicate it', async t => {
  const { state, publish, invoke } = await setup(t);
  await publish();
  assert.deepEqual((await invoke()).sent, [{ id: '2026-12-09', stories: ['en/2026-12-09'], messageId: 1 }]);
  assert.equal(state.messages.length, 1);
  assert.equal(state.messages[0].chat_id, config.chatId);
  assert.equal(state.messages[0].reply_markup.inline_keyboard[0][0].url, config.appUrl);
  assert.equal(state.messages[0].parse_mode, undefined);
  assert.match(state.messages[0].text, /2026-12-09/);
  assert.equal((await invoke()).sent.length, 0);
  assert.equal(state.messages.length, 1);
});

test('documentation-only and configuration-only commits never post', async t => {
  const { root, state, context, publish, invoke } = await setup(t);
  // An unannounced edition from an earlier failed attempt must not turn a docs run into a post.
  await publish();
  await publish(async () => writeFile(join(root, 'README.md'), 'Documentation'));
  assert.equal((await invoke()).skipped, 'no story or language changes');
  await publish(async () => {
    const config = await jsonFile(join(root, 'config/app.json'));
    config.maintenance.message = 'Changed config';
    await writeJson(join(root, 'config/app.json'), config);
  });
  assert.equal((await invoke()).skipped, 'no story or language changes');
  assert.equal(state.messages.length, 0);
  assert.notEqual(context.before, context.revision);
});

for (const override of [
  { eventName: 'pull_request' }, { eventName: 'workflow_dispatch' },
  { mode: 'catalog' }, { mode: 'reject-disabled' }, { deployResult: 'failure' },
  { deployResult: 'skipped' }, { ref: 'refs/heads/feature' },
]) {
  test('ineligible run has no network calls: ' + JSON.stringify(override), async t => {
    const { state, context, publish, invoke } = await setup(t);
    await publish(); state.calls.length = 0;
    await invoke({ context: { ...context, ...override } });
    assert.equal(state.calls.length, 0);
    assert.equal(state.messages.length, 0);
  });
}

test('disabled and future editions are excluded; they can be announced on a later content publication', async t => {
  const { root, state, publish, invoke } = await setup(t);
  await publish(async () => {
    await addStory(root, 'en', '2026-12-09');
    await addStory(root, 'nl', '2026-12-10');
    await writeJson(join(root, 'stories/en/language.json'), { code: 'en', name: 'English', enabled: false });
  });
  assert.equal((await invoke()).sent.length, 0);
  await publish(async () => writeJson(join(root, 'stories/en/language.json'), { code: 'en', name: 'English', enabled: true }));
  const result = await invoke({ now: new Date('2026-12-10T12:00:00Z') });
  assert.deepEqual(result.sent, [{ id: '2026-12-10', stories: ['nl/2026-12-10'], messageId: 1 }]);
  assert.equal(state.messages.length, 1);
  assert.ok(!state.messages[0].text.includes('2026-12-09'));
});

test('editing or removing an old edition is not a new story announcement', async t => {
  const { root, state, publish, invoke } = await setup(t);
  await publish(async () => {
    const story = await jsonFile(join(root, 'stories/en/2026-12-04/story.json'));
    story.title = 'Updated old title';
    await writeJson(join(root, 'stories/en/2026-12-04/story.json'), story);
    await rm(join(root, 'stories/en/2026-12-06'), { recursive: true });
  });
  assert.equal((await invoke()).sent.length, 0);
  assert.equal(state.messages.length, 0);
});

test('stale CDN responses fail before reserving stories; a later rerun can succeed', async t => {
  const { state, publish, invoke } = await setup(t);
  await publish(); state.stale = true;
  await assert.rejects(invoke(), /not yet verified/);
  assert.equal(state.refs.size, 1);
  assert.equal(state.messages.length, 0);
  state.stale = false;
  assert.equal((await invoke()).sent.length, 1);
});

test('Telegram timeout keeps its durable claim and redacts the token; rerun does not resend', async t => {
  const { state, publish, invoke } = await setup(t);
  await publish(); state.telegramFailure = true;
  await assert.rejects(invoke(), error => {
    assert.match(error.message, /unconfirmed.*marker retained/);
    assert.ok(!error.message.includes(config.botToken));
    return true;
  });
  assert.equal(state.refs.size, 2);
  state.telegramFailure = false;
  assert.equal((await invoke()).sent.length, 0);
  assert.equal(state.messages.length, 1);
});

test('failed claim and lost claim response never send', async t => {
  const { state, publish, invoke } = await setup(t);
  await publish(); state.claimFailure = true;
  await assert.rejects(invoke(), /Cannot reserve/);
  assert.equal(state.messages.length, 0);
  state.claimFailure = false; state.recordFailure = true;
  await assert.rejects(invoke(), /marker request failed/);
  assert.equal(state.messages.length, 0);
  state.recordFailure = false;
  assert.equal((await invoke()).sent.length, 0);
});

test('another runner claiming the story first prevents duplicate dispatch', async t => {
  const { state, publish, invoke } = await setup(t);
  await publish(); state.race = true;
  assert.equal((await invoke()).sent.length, 0);
  assert.equal(state.messages.length, 0);
});

test('missing settings or corrupt marker fail closed', async t => {
  const { state, publish, invoke } = await setup(t);
  await publish();
  await assert.rejects(invoke({ config: { ...config, timeZone: '' } }), /Missing announcement setting/);
  await assert.rejects(invoke({ config: { ...config, appUrl: 'http://example.com' } }), /HTTPS/);
  state.refs.set([...state.refs.keys()][0], 'bad-sha');
  await assert.rejects(invoke(), /Invalid announcement marker/);
  assert.equal(state.messages.length, 0);
});

test('configured time zone governs the publication date boundary', () => {
  assert.equal(localDate(new Date('2026-12-09T23:30:00Z'), 'Europe/Amsterdam'), '2026-12-10');
  assert.equal(localDate(new Date('2026-12-09T23:30:00Z'), 'America/New_York'), '2026-12-09');
});

for (const failure of ['wrongGeneration', 'story.json', 'test-placeholder.svg']) {
  test('wrong deployed generation or bytes cannot reserve a send: ' + failure, async t => {
    const { state, publish, invoke } = await setup(t);
    await publish();
    if (failure === 'wrongGeneration') state.wrongGeneration = true;
    else state.wrongBytes = failure;
    await assert.rejects(invoke(), /not yet verified/);
    assert.equal(state.refs.size, 1);
    assert.equal(state.messages.length, 0);
  });
}

test('Telegram rejection is not retried and does not print Telegram error bodies', async t => {
  const { state, publish, invoke } = await setup(t);
  await publish(); state.telegramReject = true;
  await assert.rejects(invoke(), error => {
    assert.ok(!error.message.includes(config.botToken));
    assert.match(error.message, /marker retained/);
    return true;
  });
  await invoke();
  assert.equal(state.messages.length, 1);
});

test('one daily message includes current languages, omits yesterday, and never retries a failed batch', async t => {
  const { root, state, publish, invoke } = await setup(t);
  await publish(async () => {
    await addStory(root, 'en', '2026-12-09');
    await addStory(root, 'en', '2026-12-10');
    await addStory(root, 'nl', '2026-12-09');
  });
  state.telegramFailureIndex = 1;
  const now = new Date('2026-12-10T12:00:00Z');
  await assert.rejects(invoke({ now }), /days\/2026-12-10/);
  assert.equal(state.messages.length, 1);
  assert.ok(!state.messages[0].text.includes('2026-12-09'));
  state.telegramFailureIndex = null;
  assert.equal((await invoke({ now })).sent.length, 0);
  assert.equal(state.messages.length, 1);
  assert.equal((await invoke({ now })).sent.length, 0);
});

test('message configuration validates version, required fields and supported placeholders', () => {
  validateTelegramMessage(telegramMessage);
  validateTelegramMessage({ schemaVersion: 1, messageTemplate: 'New story!', buttonLabel: 'Open' });
  for (const invalid of [null, [], { ...telegramMessage, schemaVersion: 3 },
    { ...telegramMessage, messageTemplate: undefined }, { ...telegramMessage, messageTemplate: '   ' },
    { ...telegramMessage, messageTemplate: 123 }, { ...telegramMessage, buttonLabel: '' },
    { ...telegramMessage, buttonLabel: false }, { ...telegramMessage, messageTemplate: '{unknown}' },
    { ...telegramMessage, messageTemplate: '{title' }, { ...telegramMessage, messageTemplate: 'title}' },
    { ...telegramMessage, messageTemplate: 'x'.repeat(4097) },
  ]) assert.throws(() => validateTelegramMessage(invalid), /config\/telegram.json/);
});

test('message templates preserve newlines and substitute content once as plain text', () => {
  const message = { schemaVersion: 1, messageTemplate: '{title}\n\n{date} / {languageName}\n{title}', buttonLabel: 'Read now →' };
  const result = renderTelegramMessage(message, {
    name: ' English ', date: '2026-12-09', value: { title: '<b>{date}</b> $&\nStory' },
  });
  assert.equal(result.text, '<b>{date}</b> $& Story\n\n2026-12-09 / English\n<b>{date}</b> $& Story');
  assert.equal(result.buttonLabel, 'Read now →');
});

test('expanded messages exceeding the send limit are rejected before dispatch', () => {
  assert.throws(() => renderTelegramMessage({ ...telegramMessage, messageTemplate: '{date}'.repeat(500) + '{languages}' },
    { name: 'English', date: '2026-12-09', value: { language: 'en', title: 'Not used by compact messages' } }), /Rendered Telegram message/);
});

test('editing message configuration changes the sent text and button without script changes', async t => {
  const { root, state, publish, invoke } = await setup(t);
  await publish(async () => {
    await addStory(root, 'en', '2026-12-09');
    await writeJson(join(root, 'config/telegram.json'), {
      schemaVersion: 1, messageTemplate: 'Fresh edition\n{languageName}: {title}\n{date}', buttonLabel: 'Open the app',
    });
  });
  await invoke();
  assert.match(state.messages[0].text, /^Fresh edition\nEnglish: TEST/);
  assert.ok(state.messages[0].text.endsWith('\n2026-12-09'));
  assert.equal(state.messages[0].reply_markup.inline_keyboard[0][0].text, 'Open the app');
  await publish(async () => writeJson(join(root, 'config/telegram.json'), {
    ...telegramMessage, buttonLabel: 'Another label',
  }));
  assert.equal((await invoke()).skipped, 'no story or language changes');
  assert.equal(state.messages.length, 1);
});

test('invalid configuration and oversized rendered text fail without claiming an edition', async t => {
  const { root, state, publish, invoke } = await setup(t);
  await publish();
  state.calls.length = 0;
  await writeJson(join(root, 'config/telegram.json'), { ...telegramMessage, messageTemplate: '{typo}' });
  await assert.rejects(invoke(), /config\/telegram.json/);
  assert.equal(state.calls.length, 0);
  await writeJson(join(root, 'config/telegram.json'), { ...telegramMessage, messageTemplate: '{date}'.repeat(500) + '{languages}' });
  await assert.rejects(invoke(), /Rendered Telegram message/);
  assert.equal(state.refs.size, 1);
  assert.equal(state.messages.length, 0);
});

for (const failure of [
  { method: 'getMe', status: 401, body: { ok: false, error_code: 401, description: 'Unauthorized ' + config.botToken }, reason: /Unauthorized/ },
  { method: 'getChat', status: 400, body: { ok: false, error_code: 400, description: 'Bad Request: chat not found' }, reason: /Chat not found/ },
  { method: 'getChatMember', status: 403, body: { ok: false, error_code: 403, description: 'Forbidden: bot is not a member' }, reason: /Access denied/ },
]) {
  test('preflight failure identifies ' + failure.method + ' without reserving or sending', async t => {
    const { state, publish, invoke } = await setup(t);
    await publish(); state.preflightFailure = failure;
    await assert.rejects(invoke(), error => {
      assert.match(error.message, failure.reason);
      assert.ok(!error.message.includes(config.botToken));
      return true;
    });
    assert.equal(state.refs.size, 1);
    assert.equal(state.messages.length, 0);
    assert.equal(state.calls.filter(call => call.host === 'api.telegram.org' && call.path.endsWith('/' + failure.method)).length, 1);
  });
}

for (const method of ['getMe', 'getChat', 'getChatMember']) {
  test('transient ' + method + ' transport failure recovers before one durable claim and one send', async t => {
    const { state, publish, invoke } = await setup(t);
    await publish();
    state.preflightTransport = { method, remaining: 1 };
    const delays = [];
    const result = await invoke({ pause: async ms => delays.push(ms) });
    assert.deepEqual(delays, [1000]);
    assert.equal(state.calls.filter(call => call.host === 'api.telegram.org' && call.path.endsWith('/' + method)).length, 2);
    assert.equal(result.sent.length, 1);
    assert.equal(state.messages.length, 1);
    assert.equal([...state.refs.keys()].filter(key => key.includes('/days/')).length, 1);
    await invoke();
    assert.equal(state.messages.length, 1);
  });
}

test('exhausted read-only timeouts stop before a claim and permit a later recovery', async t => {
  const { state, publish, invoke } = await setup(t);
  await publish();
  state.preflightTransport = { method: 'getChat', remaining: 3, timeout: true };
  const delays = [];
  await assert.rejects(invoke({ pause: async ms => delays.push(ms) }), error => {
    assert.match(error.message, /getChat: request timed out/);
    assert.ok(!error.message.includes(config.botToken));
    assert.ok(!error.message.includes('https://'));
    return true;
  });
  assert.deepEqual(delays, [1000, 2000]);
  assert.equal(state.calls.filter(call => call.path.endsWith('/getChat')).length, 3);
  assert.equal(state.refs.size, 1);
  assert.equal(state.messages.length, 0);
  assert.equal((await invoke()).sent.length, 1);
});

for (const body of [{ ok: false }, null]) {
  test('read-only server failure is retried, including an invalid gateway response: ' + (body === null), async () => {
    const calls = [];
    const delays = [];
    let remaining = 1;
    const fetcher = async input => {
      const method = new URL(input).pathname.split('/').at(-1);
      calls.push(method);
      if (method === 'getMe') return json({ ok: true, result: { id: 123, is_bot: true } });
      if (method === 'getChat') {
        if (remaining-- > 0) return body === null ? new Response('bad gateway', { status: 502 }) : json(body, 503);
        return json({ ok: true, result: { id: -100123, type: 'channel' } });
      }
      assert.equal(method, 'getChatMember');
      return json({ ok: true, result: { user: { id: 123 }, status: 'administrator', can_post_messages: true } });
    };
    assert.equal((await checkTelegramAccess(config, fetcher, async ms => delays.push(ms))).canPostMessages, true);
    assert.deepEqual(delays, [1000]);
    assert.deepEqual(calls, ['getMe', 'getChat', 'getChat', 'getChatMember']);
  });
}

test('read-only check validates channel identity and Post Messages without sending or markers', async () => {
  for (const [type, canPost, succeeds] of [['channel', true, true], ['private', true, false], ['channel', false, false]]) {
    const calls = [];
    const fetcher = async (input, options) => {
      const method = new URL(input).pathname.split('/').at(-1);
      calls.push(method);
      if (method === 'getMe') return json({ ok: true, result: { id: 123, is_bot: true } });
      if (method === 'getChat') return json({ ok: true, result: { id: -100123, type } });
      assert.equal(method, 'getChatMember');
      assert.equal(JSON.parse(options.body).user_id, 123);
      return json({ ok: true, result: { user: { id: 123 }, status: 'administrator', can_post_messages: canPost } });
    };
    if (succeeds) assert.equal((await checkTelegramAccess(config, fetcher)).canPostMessages, true);
    else await assert.rejects(checkTelegramAccess(config, fetcher), /channel|Post Messages/);
    assert.ok(!calls.includes('sendMessage'));
  }
});

test('preflight never logs transport exceptions containing the token and URL', async () => {
  await assert.rejects(checkTelegramAccess(config, async () => {
    throw new Error('network failure https://api.telegram.org/bot' + config.botToken);
  }, async () => {}), error => {
    assert.match(error.message, /getMe: network request failed/);
    assert.ok(!error.message.includes(config.botToken));
    assert.ok(!error.message.includes('https://'));
    return true;
  });
});

for (const fails of [false, true]) {
  test('explicit test post uses diagnostics and sends only once; failure=' + fails, async () => {
    const calls = [];
    let payload;
    const fetcher = async (input, options) => {
      assert.equal(new URL(input).hostname, 'api.telegram.org');
      const method = new URL(input).pathname.split('/').at(-1);
      calls.push(method);
      if (method === 'getMe') return json({ ok: true, result: { id: 123, is_bot: true } });
      if (method === 'getChat') return json({ ok: true, result: { id: -100123, type: 'channel' } });
      if (method === 'getChatMember') return json({ ok: true, result: {
        user: { id: 123 }, status: 'administrator', can_post_messages: true,
      } });
      assert.equal(method, 'sendMessage');
      payload = JSON.parse(options.body);
      return fails ? json({ ok: false, error_code: 403, description: 'Forbidden ' + config.botToken }, 403) :
        json({ ok: true, result: { message_id: 42 } });
    };
    const invoke = () => sendTelegramTest({ config, message: telegramMessage, fetcher, now: new Date('2026-12-10T12:00:00Z') });
    if (fails) await assert.rejects(invoke(), error => {
      assert.match(error.message, /HTTP 403, error_code=403/);
      assert.match(error.message, /no story marker was created/);
      assert.ok(!error.message.includes(config.botToken));
      return true;
    });
    else assert.deepEqual(await invoke(), { test: true, messageId: 42 });
    assert.deepEqual(calls, ['getMe', 'getChat', 'getChatMember', 'sendMessage']);
    assert.match(payload.text, /^\[TEST — no story published\]/);
    assert.equal(payload.reply_markup.inline_keyboard[0][0].url, config.appUrl);
  });
}

test('rerunning an existing workflow cannot send the test again', () => {
  const result = spawnSync(process.execPath, [resolve('scripts/telegram-announcements.mjs'), '--send-test'], {
    encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_NAME: 'workflow_dispatch',
      GITHUB_REF: 'refs/heads/main', TELEGRAM_SEND_TEST: 'true', GITHUB_RUN_ATTEMPT: '2' },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /rerunning a job will not resend/);
});

const dailyTemplate = {
  schemaVersion: 2, messageTemplate: 'Today’s stories · {date}\nNew stories are ready to read. ({languages})',
  buttonLabel: 'Read stories',
};

test('compact schema needs no row template and rejects obsolete fields or detailed placeholders', () => {
  validateTelegramMessage(dailyTemplate);
  assert.deepEqual(Object.keys(dailyTemplate).sort(), ['buttonLabel', 'messageTemplate', 'schemaVersion']);
  for (const invalid of [
    { ...dailyTemplate, schemaVersion: 3 }, { ...dailyTemplate, storyTemplate: undefined },
    { ...dailyTemplate, storyTemplate: '{languageName}: {title}' },
    { ...dailyTemplate, messageTemplate: '{stories}' }, { ...dailyTemplate, messageTemplate: '{title}' },
    { ...dailyTemplate, messageTemplate: '{languageName}' }, { ...dailyTemplate, messageTemplate: 'No languages here' },
  ]) assert.throws(() => validateTelegramMessage(invalid));
  const stories = [
    { date: '2026-12-11', name: 'English', value: { language: 'en', title: 'TODAY EN {date}' } },
    { date: '2026-12-11', name: 'Nederlands', value: { language: 'nl', title: 'TODAY NL' } },
  ];
  const rendered = renderTelegramAnnouncement(dailyTemplate, stories, '2026-12-11');
  assert.equal(rendered.text, 'Today’s stories · 2026-12-11\nNew stories are ready to read. (EN, NL)');
  assert.equal(renderTelegramAnnouncement(dailyTemplate, stories.map(story => ({ date: story.date,
    value: { language: story.value.language } })), '2026-12-11').text, rendered.text);
  assert.throws(() => renderTelegramAnnouncement(dailyTemplate, [stories[0], { ...stories[1], date: '2026-12-10' }], '2026-12-11'), /only stories for its date/);
});

test('yesterday backlog and two new language editions produce one current-day post; later same-day edits do not add another', async t => {
  const { root, state, context, publish, invoke } = await setup(t);
  await publish(async () => {
    await addStory(root, 'nl', '2026-12-08'); // Unclaimed yesterday's edition: never announce it today.
    await addStory(root, 'en', '2026-12-09');
    await addStory(root, 'nl', '2026-12-09');
    for (const [code, title] of [['en', 'TODAY EN'], ['nl', 'TODAY NL']]) {
      const path = join(root, 'stories', code, '2026-12-09/story.json');
      await writeJson(path, { ...await jsonFile(path), title });
    }
    await writeJson(join(root, 'config/telegram.json'), dailyTemplate);
  });
  const result = await invoke();
  assert.equal(result.sent.length, 1);
  assert.deepEqual(result.sent[0].stories, ['en/2026-12-09', 'nl/2026-12-09']);
  assert.equal(state.messages.length, 1);
  assert.equal(state.messages[0].text, 'Today’s stories · 2026-12-09\nNew stories are ready to read. (EN, NL)');
  assert.ok(!state.messages[0].text.includes('2026-12-08'));
  assert.equal(state.refs.size, 2); // Baseline and one daily claim, no per-edition writes.
  await invoke();
  await publish(async () => {
    const path = join(root, 'stories/nl/2026-12-09/story.json');
    await writeJson(path, { ...await jsonFile(path), title: 'Corrected today title' });
  });
  assert.equal((await invoke()).sent.length, 0);
  assert.equal(state.messages.length, 1);
  await publish(async () => {
    await addStory(root, 'en', '2026-12-10');
    await addStory(root, 'nl', '2026-12-10');
  });
  assert.equal((await invoke({ now: new Date('2026-12-10T12:00:00Z') })).sent.length, 1);
  assert.equal(state.messages.length, 2);
  assert.ok(!state.messages[1].text.includes('2026-12-09'));
  assert.ok(context.revision);
});

test('old per-story claims suppress regrouping the same day during migration', async t => {
  const { root, state, context, publish, invoke } = await setup(t);
  await publish(async () => {
    await addStory(root, 'en', '2026-12-09');
    await addStory(root, 'nl', '2026-12-09');
  });
  const prefix = [...state.refs.keys()][0].replace(/baseline$/, '');
  state.refs.set(prefix + 'stories/en/2026-12-09', context.revision);
  assert.equal((await invoke()).skipped, 'legacy announcement already reserved for this date');
  assert.equal(state.messages.length, 0);
  assert.equal(state.refs.size, 2);
});

test('compact daily template lists dynamic language codes once without flags or story titles', () => {
  const message = { ...dailyTemplate, messageTemplate: 'Today’s stories · {date}\nNew stories are ready to read. ({languages})' };
  const stories = ['nl', 'en', 'fr', 'nl'].map(code => ({ name: code, date: '2026-12-11',
    value: { language: code, title: 'TITLE MUST NOT APPEAR' } }));
  const rendered = renderTelegramAnnouncement(message, stories, '2026-12-11');
  assert.equal(rendered.text, 'Today’s stories · 2026-12-11\nNew stories are ready to read. (EN, FR, NL)');
  assert.equal(rendered.buttonLabel, 'Read stories');
  assert.throws(() => renderTelegramAnnouncement(message, [{ ...stories[0], value: { language: 'zz', title: 'Invalid language fixture' } }], '2026-12-11'), /ISO 639-1/);
});

test('compact configuration sends a single current-date language summary', async t => {
  const { root, state, publish, invoke } = await setup(t);
  await publish(async () => {
    await addStory(root, 'en', '2026-12-09');
    await addStory(root, 'nl', '2026-12-09');
    await addStory(root, 'nl', '2026-12-08');
    await writeJson(join(root, 'config/telegram.json'), { ...dailyTemplate,
      messageTemplate: 'Today’s stories · {date}\nNew stories are ready to read. ({languages})' });
  });
  assert.equal((await invoke()).sent.length, 1);
  assert.equal(state.messages[0].text, 'Today’s stories · 2026-12-09\nNew stories are ready to read. (EN, NL)');
  assert.equal(state.messages[0].reply_markup.inline_keyboard[0][0].text, 'Read stories');
});
