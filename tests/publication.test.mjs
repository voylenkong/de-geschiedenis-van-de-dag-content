import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';
import { once } from 'node:events';
import { seed, writeJson, addStory } from './fixtures.mjs';
import { build, jsonFile } from '../scripts/generate-manifest.mjs';
import { contentServer } from '../scripts/serve.mjs';
import { verifyPublication } from '../scripts/verify-publication.mjs';

const origin = 'http://127.0.0.1:5174';
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'history-publication-'));
  t.after(async () => {
    const child = relative(resolve(tmpdir()), resolve(root));
    assert.ok(child.startsWith('history-publication-') && !child.includes('/') && !child.includes('\\'));
    await rm(root, { recursive: true, force: true });
  });
  await seed(root); await build(root);
  const server = contentServer(root, origin);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(done => server.close(done)));
  return { root, base: 'http://127.0.0.1:' + server.address().port, dist: join(root, 'dist') };
}

test('publication verifier checks all assets via HTTP, MIME, CORS and exact bytes', async t => {
  const { base, dist } = await setup(t);
  const result = await verifyPublication(base, { dist, origin });
  assert.equal(result.files.length, 14);
  assert.ok(result.files.every(file => file.cors === origin));
  assert.ok(result.files.filter(file => file.path.endsWith('.json')).every(file => file.cacheControl === 'no-store'));
});

test('failed build of disabled language keeps previous HTTP publication byte-for-byte', async t => {
  const { base, root, dist } = await setup(t);
  const before = await verifyPublication(base, { dist, origin });
  await writeJson(join(root, 'stories/nl/language.json'), { code: 'nl', name: 'Nederlands', enabled: false });
  const path = join(root, 'stories/nl/2026-12-04/story.json');
  const story = await jsonFile(path); delete story.levels.B2; await writeJson(path, story);
  await assert.rejects(build(root));
  const after = await verifyPublication(base, { dist, origin });
  assert.equal(after.generatedAt, before.generatedAt);
  assert.deepEqual(after.files.map(file => file.sha256), before.files.map(file => file.sha256));
});

test('add/delete/rename/disable/new language and replacement image reach the served snapshot', async t => {
  const { base, root, dist } = await setup(t);
  await addStory(root, 'en', '2026-12-08');
  await rm(join(root, 'stories/en/2026-12-06'), { recursive: true });
  await writeJson(join(root, 'stories/en/language.json'), { code: 'en', name: 'English renamed', enabled: true });
  await writeJson(join(root, 'stories/nl/language.json'), { code: 'nl', name: 'Nederlands', enabled: false });
  await addStory(root, 'fr', '2026-12-08');
  await writeJson(join(root, 'stories/fr/language.json'), { code: 'fr', name: 'Français', enabled: true });
  const directory = join(root, 'stories/en/2026-12-04');
  const story = await jsonFile(join(directory, 'story.json')); story.image = 'replacement-v2.svg';
  await writeJson(join(directory, 'story.json'), story);
  const replacement = (await readFile(join(directory, 'test-placeholder.svg'), 'utf8'))
    .replace('TEST FIXTURE - NOT HISTORY', 'TEST FIXTURE V2 - NOT HISTORY');
  await writeFile(join(directory, story.image), replacement);
  await build(root);
  const manifest = await jsonFile(join(dist, 'manifest.json'));
  assert.deepEqual(manifest.languages.map(language => language.code), ['en', 'fr']);
  assert.equal(manifest.languages[0].name, 'English renamed');
  assert.deepEqual(manifest.languages[0].dates, ['2026-12-04', '2026-12-07', '2026-12-08']);
  const checked = await verifyPublication(base, { dist, origin });
  assert.ok(checked.files.some(file => file.path.endsWith('replacement-v2.svg')));
  for (const path of ['/stories/nl/2026-12-04/story.json', '/stories/en/2026-12-06/story.json',
    '/stories/en/2026-12-04/test-placeholder.svg', '/README.md', '/stories/en/language.json']) {
    const response = await fetch(base + path); assert.equal(response.status, 404); await response.arrayBuffer();
  }
});

for (const failure of ['bytes', 'MIME', 'CORS', 'HTTP']) {
  test('publication verifier rejects ' + failure + ' without treating it as success', async t => {
    const { base, dist } = await setup(t);
    const fetcher = async (url, options) => {
      assert.equal(options.cache, 'no-store');
      const response = await fetch(url, options);
      const body = await response.arrayBuffer();
      const headers = new Headers(response.headers);
      if (failure === 'MIME') headers.set('content-type', 'text/html');
      if (failure === 'CORS') headers.delete('access-control-allow-origin');
      return new Response(failure === 'bytes' ? 'stale CDN response' : body, {
        status: failure === 'HTTP' ? 404 : 200, headers,
      });
    };
    await assert.rejects(verifyPublication(base, { dist, origin, fetcher }));
  });
}

test('artifact verifier rejects accidental source files before HTTP requests', async t => {
  const { base, dist } = await setup(t);
  await writeFile(join(dist, 'README.md'), 'must not publish');
  await assert.rejects(verifyPublication(base, { dist, origin }), /Unexpected\/missing public files/);
  assert.match(await readFile(join(dist, 'README.md'), 'utf8'), /must not publish/);
});
