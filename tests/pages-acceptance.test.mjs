import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { seed } from './fixtures.mjs';
import { build, jsonFile } from '../scripts/generate-manifest.mjs';
import { acceptanceSnapshot } from './pages-acceptance.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'history-pages-fixture-'));
  const rel = relative(resolve(tmpdir()), resolve(root));
  assert.ok(rel.startsWith('history-pages-fixture-') && !rel.includes('/') && !rel.includes('\\'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await seed(root); await build(root);
  return root;
}
test('normal Pages mode uses the existing generated snapshot', async t => {
  const root = await fixture(t);
  const before = await readFile(join(root, 'dist/manifest.json'));
  assert.equal((await acceptanceSnapshot('normal', root)).path, join(root, 'dist'));
  assert.deepEqual(await readFile(join(root, 'dist/manifest.json')), before);
});
test('catalog Pages mode changes only a temporary copy and preserves image bytes', async t => {
  const root = await fixture(t);
  const before = await readFile(join(root, 'stories/en/language.json'));
  const originalImage = await readFile(join(root, 'stories/en/2026-12-07/test-placeholder.svg'));
  const result = await acceptanceSnapshot('catalog', root, root);
  const manifest = await jsonFile(join(result.path, 'manifest.json'));
  assert.equal(result.disabled, 'nl');
  assert.equal(result.removed, 'en/2026-12-04');
  assert.deepEqual(manifest.languages.map(value => value.code), ['en', 'fr']);
  assert.equal(manifest.languages[0].name, 'English (controle)');
  assert.deepEqual(manifest.languages[0].dates, ['2026-12-06', '2026-12-07']);
  assert.equal(manifest.languages[1].dates.length, 0);
  assert.deepEqual(await readFile(join(root, 'stories/en/language.json')), before);
  const image = result.image;
  assert.deepEqual(await readFile(join(result.path, 'stories', image.language, image.date, image.next)),
    await readFile(join(root, 'stories', image.language, image.date, image.previous)));
  assert.deepEqual(await readFile(join(root, 'stories/en/2026-12-07/test-placeholder.svg')), originalImage);
  await assert.rejects(readFile(join(result.path, 'stories', image.language, image.date, image.previous)));
});
test('invalid disabled-language copy fails without changing source or previous output', async t => {
  const root = await fixture(t);
  const before = await readFile(join(root, 'dist/manifest.json'));
  const story = await readFile(join(root, 'stories/nl/2026-12-04/story.json'));
  await assert.rejects(acceptanceSnapshot('reject-disabled', root, root), /B2/);
  assert.deepEqual(await readFile(join(root, 'dist/manifest.json')), before);
  assert.deepEqual(await readFile(join(root, 'stories/nl/2026-12-04/story.json')), story);
});
