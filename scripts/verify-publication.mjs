import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, jsonFile } from './generate-manifest.mjs';
import { validateConfig, validateStory, validateLanguage, calendarDate } from './validate.mjs';

const TYPES = { '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif' };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function files(root, prefix = '') {
  const result = [];
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    assert.ok(!entry.isSymbolicLink(), 'Publication must not contain symlinks');
    const name = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await files(root, name + '/'));
    else { assert.ok(entry.isFile(), 'Expected ordinary asset'); result.push(name); }
  }
  return result;
}

export async function verifyPublication(baseUrl, {
  dist = join(ROOT, 'dist'), origin, fetcher = globalThis.fetch,
} = {}) {
  const base = new URL(baseUrl);
  assert.ok(['http:', 'https:'].includes(base.protocol) && !base.username && !base.password &&
    !base.search && !base.hash, 'Expected public HTTP(S) base URL without query/fragment');
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  if (origin) {
    const parsedOrigin = new URL(origin);
    assert.ok(['http:', 'https:'].includes(parsedOrigin.protocol), 'Expected HTTP(S) frontend origin');
    assert.equal(parsedOrigin.origin, origin, 'Expected frontend origin');
  }
  const stat = await lstat(dist);
  assert.ok(stat.isDirectory() && !stat.isSymbolicLink(), 'Expected ordinary dist directory');
  validateConfig(await jsonFile(join(dist, 'config/app.json')));
  const manifest = await jsonFile(join(dist, 'manifest.json'));
  assert.equal(manifest.schemaVersion, 1);
  assert.ok(typeof manifest.generatedAt === 'string' && Number.isFinite(Date.parse(manifest.generatedAt)));
  assert.ok(Array.isArray(manifest.languages));
  const expected = new Set(['manifest.json', 'config/app.json']);
  const codes = new Set();
  for (const language of manifest.languages) {
    validateLanguage({ code: language.code, name: language.name, enabled: true }, language.code);
    assert.ok(!codes.has(language.code), 'Duplicate language'); codes.add(language.code);
    assert.ok(Array.isArray(language.dates));
    assert.deepEqual(language.dates, [...new Set(language.dates)].sort());
    for (const date of language.dates) {
      calendarDate(date);
      const directory = 'stories/' + language.code + '/' + date + '/';
      const story = await jsonFile(join(dist, directory, 'story.json'));
      validateStory(story, language.code, date);
      expected.add(directory + 'story.json'); expected.add(directory + story.image);
    }
  }
  assert.deepEqual((await files(dist)).sort(), [...expected].sort(), 'Unexpected/missing public files');
  const observations = [];
  for (const path of [...expected].sort()) {
    const started = Date.now();
    const response = await fetcher(new URL(path, base).href, {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: origin ? { Origin: origin } : {},
    });
    assert.equal(response.status, 200, path + ': HTTP error');
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    assert.equal(mime, TYPES[extname(path).toLowerCase()], path + ': incorrect MIME');
    const cors = response.headers.get('access-control-allow-origin');
    assert.ok(cors === '*' || (origin && cors === origin), path + ': CORS does not allow frontend');
    const received = Buffer.from(await response.arrayBuffer());
    assert.equal(hash(received), hash(await readFile(join(dist, path))), path + ': stale or changed bytes');
    observations.push({ path, sha256: hash(received), milliseconds: Date.now() - started,
      cacheControl: response.headers.get('cache-control'), age: response.headers.get('age'), cors });
  }
  return { baseUrl: base.href, generatedAt: manifest.generatedAt, files: observations };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [baseUrl, ...args] = process.argv.slice(2);
    const options = {};
    for (let index = 0; index < args.length; index += 2) {
      const flag = args[index];
      assert.ok(['--dist', '--origin'].includes(flag) && args[index + 1], 'Invalid CLI option');
      const name = flag.slice(2); assert.ok(!(name in options), 'Duplicate CLI option');
      options[name] = args[index + 1];
    }
    assert.ok(baseUrl, 'Usage: node scripts/verify-publication.mjs <base-url> [--dist directory] [--origin frontend-origin]');
    console.log(JSON.stringify(await verifyPublication(baseUrl, options), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
