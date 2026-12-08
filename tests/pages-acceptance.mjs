// Manual Pages acceptance only. Never edit the repository's real input files.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, writeFile, rm, rename, appendFile, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, build, scan, jsonFile } from '../scripts/generate-manifest.mjs';

const writeJson = (path, value) => writeFile(path, JSON.stringify(value, null, 2) + '\n');
export async function acceptanceSnapshot(mode, root = ROOT, temporaryParent = tmpdir()) {
  assert.ok(['normal', 'catalog', 'reject-disabled'].includes(mode), 'Unknown acceptance mode');
  if (mode === 'normal') {
    await jsonFile(join(root, 'dist/manifest.json'));
    return { path: join(root, 'dist'), mode };
  }
  const source = await scan(root);
  const retained = source.languages.find(language => language.dates.length > 1);
  const disabled = source.languages.find(language => language !== retained && language.dates.length);
  assert.ok(retained && disabled, 'Acceptance requires two active languages and multiple dates');
  const temporary = await mkdtemp(join(temporaryParent, 'history-pages-check-'));
  // Validate the resolved cleanup boundary once; never remove a repository path.
  const child = relative(resolve(temporaryParent), resolve(temporary));
  assert.ok(child.startsWith('history-pages-check-') && !child.includes('/') && !child.includes('\\'));
  try {
    await cp(join(root, 'config'), join(temporary, 'config'), { recursive: true });
    await cp(join(root, 'stories'), join(temporary, 'stories'), { recursive: true });
    const disabledPath = join(temporary, 'stories', disabled.code, 'language.json');
    const disabledConfig = await jsonFile(disabledPath);
    disabledConfig.enabled = false;
    await writeJson(disabledPath, disabledConfig);
    if (mode === 'reject-disabled') {
      const storyPath = join(temporary, 'stories', disabled.code, disabled.dates[0], 'story.json');
      const value = await jsonFile(storyPath);
      delete value.levels.B2;
      await writeJson(storyPath, value);
      // Intentionally uncaught at CLI: build job must fail and deploy must skip.
      await build(temporary);
      throw new Error('Invalid disabled-language story was unexpectedly accepted');
    }
    const renamedPath = join(temporary, 'stories', retained.code, 'language.json');
    const renamed = await jsonFile(renamedPath);
    renamed.name += ' (controle)';
    await writeJson(renamedPath, renamed);
    const removedDate = retained.dates[0];
    const removedPath = resolve(temporary, 'stories', retained.code, removedDate);
    assert.ok(removedPath.startsWith(resolve(temporary, 'stories') + (process.platform === 'win32' ? '\\' : '/')));
    await rm(removedPath, { recursive: true });
    const date = retained.dates[1];
    const storyPath = join(temporary, 'stories', retained.code, date, 'story.json');
    const value = await jsonFile(storyPath);
    const previousImage = value.image;
    const nextImage = 'pages-check-' + previousImage;
    const imagePath = join(dirname(storyPath), previousImage);
    assert.ok((await lstat(imagePath)).isFile());
    await rename(imagePath, join(dirname(storyPath), nextImage));
    value.image = nextImage;
    await writeJson(storyPath, value);
    // An empty, valid language tests discovery without inventing a learning story.
    const candidates = [['fr', 'Français'], ['de', 'Deutsch'], ['es', 'Español']];
    const added = candidates.find(([code]) => !source.languages.some(language => language.code === code));
    assert.ok(added, 'No unused acceptance language');
    await mkdir(join(temporary, 'stories', added[0]));
    await writeJson(join(temporary, 'stories', added[0], 'language.json'), { code: added[0], name: added[1], enabled: true });
    await build(temporary);
    return { path: join(temporary, 'dist'), mode, removed: retained.code + '/' + removedDate,
      disabled: disabled.code, renamed: retained.code, added: added[0],
      image: { language: retained.code, date, previous: previousImage, next: nextImage } };
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await acceptanceSnapshot(process.argv[2] || 'normal');
    console.log(JSON.stringify(result));
    if (process.env.GITHUB_OUTPUT) {
      assert.ok(!/[\r\n]/.test(result.path));
      await appendFile(process.env.GITHUB_OUTPUT, 'path=' + result.path + '\n');
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
