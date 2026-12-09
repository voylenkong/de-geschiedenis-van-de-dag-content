import { readdir, readFile, lstat, mkdir, writeFile, copyFile, rename, rm } from 'node:fs/promises';
import { resolve, join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { calendarDate, languageCode, validateConfig, validateLanguage, validateStory, validateTelegramMessage } from './validate.mjs';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export async function plainFile(path) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(path + ': expected ordinary file (no symlinks)');
}
async function directory(path) {
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(path + ': expected ordinary directory (no symlinks)');
}
export async function jsonFile(path) {
  await plainFile(path);
  try { return JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')); }
  catch (error) { throw new Error(path + ': cannot read JSON: ' + error.message); }
}
async function folders(path, allowedFiles = []) {
  await directory(path);
  const names = [];
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error(join(path, entry.name) + ': symlinks not supported');
    if (entry.isDirectory()) names.push(entry.name);
    else if (!allowedFiles.includes(entry.name)) throw new Error(join(path, entry.name) + ': unexpected entry');
  }
  return names.sort();
}
export async function scan(root = ROOT) {
  await directory(root);
  await directory(join(root, 'config'));
  const config = await jsonFile(join(root, 'config/app.json'));
  validateConfig(config);
  const telegramMessage = await jsonFile(join(root, 'config/telegram.json'));
  validateTelegramMessage(telegramMessage);
  const languages = [];
  const files = [];
  let storyCount = 0;
  for (const code of await folders(join(root, 'stories'))) {
    languageCode(code, 'stories/' + code);
    const languageRoot = join(root, 'stories', code);
    const language = await jsonFile(join(languageRoot, 'language.json'));
    validateLanguage(language, code, 'stories/' + code + '/language.json');
    const dates = [];
    for (const date of await folders(languageRoot, ['language.json'])) {
      calendarDate(date, 'stories/' + code + '/' + date);
      const storyRoot = join(languageRoot, date);
      const story = await jsonFile(join(storyRoot, 'story.json'));
      validateStory(story, code, date, 'stories/' + code + '/' + date + '/story.json');
      await plainFile(join(storyRoot, story.image));
      for (const item of await readdir(storyRoot, { withFileTypes: true })) {
        if (!item.isFile() || item.isSymbolicLink()) throw new Error(join(storyRoot, item.name) + ': expected ordinary asset file');
      }
      storyCount++;
      dates.push(date);
      if (language.enabled) {
        files.push({ source: join(storyRoot, 'story.json'), target: join('stories', code, date, 'story.json') });
        files.push({ source: join(storyRoot, story.image), target: join('stories', code, date, story.image) });
      }
    }
    if (language.enabled) languages.push({ code, name: language.name, dates });
  }
  return { config, languages, files, storyCount, telegramMessage };
}
function managedOutput(root, path) {
  const rel = relative(resolve(root), resolve(path));
  if (!rel || rel.startsWith('..') || rel.includes('/') || rel.includes('\\') ||
      !(rel === 'dist' || rel.startsWith('.dist-'))) throw new Error('Refusing unmanaged output path: ' + path);
}
export async function build(root = ROOT, { validateOnly = false } = {}) {
  // No output mutations until every language (including disabled) has passed validation.
  const snapshot = await scan(root);
  if (validateOnly) return snapshot;
  const output = join(root, 'dist');
  const stage = join(root, '.dist-stage-' + randomUUID());
  const backup = join(root, '.dist-backup-' + randomUUID());
  for (const path of [output, stage, backup]) managedOutput(root, path);
  let movedOld = false;
  try {
    await mkdir(stage);
    await mkdir(join(stage, 'config'));
    await writeFile(join(stage, 'config/app.json'), JSON.stringify(snapshot.config, null, 2) + '\n');
    const manifest = { schemaVersion: 1, generatedAt: new Date().toISOString(), languages: snapshot.languages };
    await writeFile(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    for (const file of snapshot.files) {
      const destination = join(stage, file.target);
      await mkdir(dirname(destination), { recursive: true });
      await copyFile(file.source, destination);
    }
    try {
      await directory(output);
      await rename(output, backup);
      movedOld = true;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    try { await rename(stage, output); }
    catch (error) {
      if (movedOld) { await rename(backup, output); movedOld = false; }
      throw error;
    }
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  if (movedOld) await rm(backup, { recursive: true });
  return snapshot;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--validate-only')) { console.error('Usage: node scripts/generate-manifest.mjs [--validate-only]'); process.exitCode = 1; }
  else {
    try {
      const result = await build(ROOT, { validateOnly: args.includes('--validate-only') });
      console.log('Validated ' + result.storyCount + ' stories; ' + result.languages.length + ' active languages.' +
        (args.includes('--validate-only') ? '' : ' Output: dist/'));
    } catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
