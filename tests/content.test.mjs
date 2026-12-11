import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, readdir, rename, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { build, jsonFile, ROOT } from '../scripts/generate-manifest.mjs';
import { contentServer } from '../scripts/serve.mjs';
import { calendarDate, validateConfig, validateStory, validateLanguage } from '../scripts/validate.mjs';
import { seed, addStory, config, story, writeJson } from './fixtures.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'history-content-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await seed(root);
  return root;
}
async function tree(root, prefix = '') {
  const result = {};
  for (const entry of (await readdir(join(root, prefix), { withFileTypes: true })).sort((a,b) => a.name.localeCompare(b.name))) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) Object.assign(result, await tree(root, path));
    else result[path] = (await readFile(join(root, path))).toString('base64');
  }
  return result;
}
async function edit(root, path, mutate) {
  const full = join(root, path);
  const value = await jsonFile(full); mutate(value); await writeJson(full, value);
}
test('build catalog, optional credit, public-only output, additions/deletions and disabled languages', async t => {
  const root = await fixture(t);
  await edit(root, 'stories/en/2026-12-04/story.json', s => { delete s.imageCredit; });
  await build(root);
  let manifest = await jsonFile(join(root, 'dist/manifest.json'));
  assert.equal(manifest.schemaVersion, 1);
  assert.ok(Number.isFinite(Date.parse(manifest.generatedAt)));
  assert.deepEqual(manifest.languages.map(l => l.code), ['en', 'nl']);
  assert.deepEqual(manifest.languages[1].dates, ['2026-12-04', '2026-12-07', '2099-12-31']);
  assert.equal(manifest.languages[0].dates.includes('2026-12-05'), false);
  assert.deepEqual(Object.keys(manifest.languages[0]).sort(), ['code', 'dates', 'name']);
  const output = await tree(join(root, 'dist'));
  assert.equal(Object.keys(output).length, 14);
  assert.ok(Object.keys(output).every(p => p === 'manifest.json' || p === join('config','app.json') || /story.json$|test-placeholder.svg$/.test(p)));
  await addStory(root, 'en', '2026-12-08');
  await rm(join(root, 'stories/en/2026-12-06'), { recursive: true });
  await edit(root, 'stories/nl/language.json', l => { l.enabled = false; });
  await edit(root, 'stories/en/language.json', l => { l.name = 'English renamed'; });
  await build(root);
  manifest = await jsonFile(join(root, 'dist/manifest.json'));
  assert.deepEqual(manifest.languages, [{ code: 'en', name: 'English renamed', dates: ['2026-12-04', '2026-12-07', '2026-12-08'] }]);
  assert.ok(!(join('stories/nl/2026-12-04/story.json') in await tree(join(root, 'dist'))));
  await edit(root, 'stories/nl/language.json', l => { l.enabled = true; });
  await build(root);
  assert.equal((await jsonFile(join(root, 'dist/manifest.json'))).languages.length, 2);
});
const badStories = [
  ['schema version', s => { s.schemaVersion = 2; }],
  ['wrong language', s => { s.language = 'nl'; }],
  ['wrong date', s => { s.date = '2026-12-05'; }],
  ['invalid calendar date', s => { s.date = '2026-02-30'; }],
  ['missing title', s => { delete s.title; }],
  ['blank text', s => { s.levels.A1.text = ' '; }],
  ['missing level', s => { delete s.levels.B2; }],
  ['empty sources', s => { s.sources = []; }],
  ['bad source URL', s => { s.sources[0].url = 'javascript:alert(1)'; }],
  ['blank source title', s => { s.sources[0].title = ''; }],
  ['empty quiz', s => { s.levels.A0.quiz = []; }],
  ['wrong options count', s => { s.levels.B1.quiz[0].options.pop(); }],
  ['blank option', s => { s.levels.B1.quiz[0].options[0] = ''; }],
  ['fractional index', s => { s.levels.B2.quiz[0].correctIndex = 0.5; }],
  ['out of bounds index', s => { s.levels.B2.quiz[0].correctIndex = 4; }],
  ['negative index', s => { s.levels.B2.quiz[0].correctIndex = -1; }],
  ['invalid credit', s => { s.imageCredit = { text: ' ' }; }],
  ['image traversal', s => { s.image = '../private.png'; }]
];
for (const [name, mutate] of badStories) test('reject ' + name + ' without replacing previous output', async t => {
  const root = await fixture(t); await build(root);
  const before = await tree(join(root, 'dist'));
  await edit(root, 'stories/en/2026-12-04/story.json', mutate);
  await assert.rejects(build(root));
  assert.deepEqual(await tree(join(root, 'dist')), before);
});
test('missing image, wrong path, invalid JSON/config/language and disabled corrupt story preserve output', async t => {
  const cases = [
    async r => rm(join(r, 'stories/en/2026-12-04/test-placeholder.svg')),
    async r => rename(join(r, 'stories/en/2026-12-04'), join(r, 'stories/en/2026-02-30')),
    async r => rename(join(r, 'stories/en/2026-12-04'), join(r, 'stories/en/2026-12-03')),
    async r => writeFile(join(r, 'stories/en/2026-12-04/story.json'), '{'),
    async r => edit(r, 'config/app.json', c => { c.network.requestTimeoutMs = 0; }),
    async r => rm(join(r, 'config/telegram.json')),
    async r => writeFile(join(r, 'config/telegram.json'), '{'),
    async r => edit(r, 'config/telegram.json', c => { c.messageTemplate = '{unknown}'; }),
    async r => edit(r, 'config/telegram.json', c => { c.buttonLabel = ''; }),
    async r => edit(r, 'config/telegram.json', c => { c.storyTemplate = '{languageName}: {title}'; }),
    async r => edit(r, 'stories/en/language.json', l => { l.code = 'nl'; }),
    async r => { await edit(r, 'stories/en/language.json', l => { l.enabled = false; }); await edit(r, 'stories/en/2026-12-04/story.json', s => { s.levels.A0.quiz = []; }); }
  ];
  for (const mutate of cases) {
    const root = await fixture(t); await build(root);
    const before = await tree(join(root, 'dist'));
    await mutate(root); await assert.rejects(build(root));
    assert.deepEqual(await tree(join(root, 'dist')), before);
  }
});
test('config boundaries, mandatory levels and font variants', () => {
  validateConfig(config);
  for (const mutate of [
    c => { c.schemaVersion = 2; }, c => { delete c.app; },
    c => { c.app.defaultLocale = 'nl'; }, c => { c.learning.availableLevels.pop(); },
    c => { c.learning.defaultLevel = 'A0'; }, c => { c.features.quiz = 'true'; },
    c => { c.appearance.theme = 'system'; }, c => { delete c.appearance.fontSizes.small; },
    c => { c.appearance.fontSizes.large = 33; }, c => { c.appearance.fontSizes.small = 16; },
    c => { c.network.requestTimeoutMs = 60001; }, c => { c.network.retryAttempts = 4; },
    c => { c.maintenance.message = ''; }, c => { c.content = { hideFutureStories: false }; }
  ]) { const c = structuredClone(config); mutate(c); assert.throws(() => validateConfig(c)); }
  const boundary = structuredClone(config);
  boundary.network = { requestTimeoutMs: 1000, retryAttempts: 0 }; validateConfig(boundary);
  boundary.network = { requestTimeoutMs: 60000, retryAttempts: 3 }; validateConfig(boundary);
  const s = story('en', '2026-12-04'); s.levels.A0.quiz[0].correctIndex = 3;
  validateStory(s, 'en', '2026-12-04');
  calendarDate('2024-02-29'); assert.throws(() => calendarDate('2026-02-29'));
  assert.throws(() => calendarDate('0000-01-01'));
  assert.throws(() => validateLanguage({ code: 'zz', name: 'Test', enabled: true }, 'zz'));
});
test('new language is discovered without changing code', async t => {
  const root = await fixture(t);
  await mkdir(join(root, 'stories/fr'));
  await writeJson(join(root, 'stories/fr/language.json'), { code: 'fr', name: 'Français', enabled: true });
  await build(root);
  assert.ok((await jsonFile(join(root, 'dist/manifest.json'))).languages.some(l => l.code === 'fr'));
});
test('validate-only does not write output and malformed CLI input has nonzero exit', async t => {
  const root = await fixture(t);
  const result = await build(root, { validateOnly: true }); assert.equal(result.storyCount, 6);
  await assert.rejects(readFile(join(root, 'dist/manifest.json')));
  const cli = spawnSync(process.execPath, [join(ROOT, 'scripts/generate-manifest.mjs'), '--unknown'], { encoding: 'utf8' });
  assert.equal(cli.status, 1);
});
test('CLI validates then fails with nonzero exit preserving old output', async t => {
  const root = await fixture(t);
  await mkdir(join(root, 'scripts'));
  for (const name of ['generate-manifest.mjs', 'validate.mjs']) await copyFile(join(ROOT, 'scripts', name), join(root, 'scripts', name));
  const command = () => spawnSync(process.execPath, [join(root, 'scripts/generate-manifest.mjs')], { encoding: 'utf8' });
  assert.equal(command().status, 0);
  const before = await tree(join(root, 'dist'));
  await edit(root, 'stories/en/2026-12-04/story.json', s => { s.levels.A0.quiz = []; });
  const result = command(); assert.equal(result.status, 1); assert.match(result.stderr, /quiz/);
  assert.deepEqual(await tree(join(root, 'dist')), before);
});
test('HTTP JSON/images, CORS, HEAD, methods and filesystem isolation', async t => {
  const root = await fixture(t); await build(root);
  const server = contentServer(root);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const path of ['/config/app.json','/manifest.json','/stories/en/2026-12-04/story.json']) {
    const response = await fetch(base + path, { headers: { Origin: 'http://127.0.0.1:5173' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('content-type'), /application\/json/);
    await response.json();
  }
  const image = await fetch(base + '/stories/en/2026-12-04/test-placeholder.svg');
  assert.equal(image.status, 200); assert.equal(image.headers.get('content-type'), 'image/svg+xml');
  assert.match(await image.text(), /TEST FIXTURE/);
  const denied = await fetch(base + '/manifest.json', { headers: { Origin: 'http://untrusted.example' } });
  assert.equal(denied.headers.get('access-control-allow-origin'), null); await denied.arrayBuffer();
  const head = await fetch(base + '/manifest.json', { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
  const options = await fetch(base + '/manifest.json', { method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:5173' } });
  assert.equal(options.status, 204);
  const post = await fetch(base + '/manifest.json', { method: 'POST' }); assert.equal(post.status, 405); await post.arrayBuffer();
  for (const path of ['/scripts/validate.mjs','/README.md','/stories/en/language.json','/stories/en/2026-12-05/story.json','/.git/config']) {
    const response = await fetch(base + path); assert.equal(response.status, 404); await response.arrayBuffer();
  }
  const status = await new Promise((resolve, reject) => {
    http.get(base + '/%2e%2e%5cpackage.json', res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(status, 400);
});
