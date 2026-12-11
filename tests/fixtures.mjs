import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LEVELS } from '../scripts/validate.mjs';

export const config = {
  schemaVersion: 1,
  app: { name: 'History of the Day — TEST CONTENT', defaultLocale: 'en' },
  learning: { availableLevels: LEVELS, defaultLevel: 'A1' },
  features: { archive: true, quiz: true, pullToRefresh: true, sources: true, fontSizeControl: true },
  appearance: { theme: 'auto', defaultFontSize: 'medium', fontSizes: { small: 14, medium: 16, large: 20 } },
  network: { requestTimeoutMs: 10000, retryAttempts: 2 },
  maintenance: { enabled: false, message: 'The application is temporarily unavailable.' }
};
export const telegramMessage = {
  schemaVersion: 2,
  messageTemplate: 'Today’s stories · {date}\nNew stories are ready to read. ({languages})',
  buttonLabel: 'Read stories',
};
export async function writeJson(path, value) {
  await writeFile(path, JSON.stringify(value, null, 2) + '\n');
}
export function story(code, date) {
  const nl = code === 'nl';
  const base = {
    schemaVersion: 1, language: code, date,
    title: nl ? 'TEST — De blauwe doos' : 'TEST — The green bell',
    description: nl ? 'FICTIEVE TESTDATA. Geen historische gebeurtenis. De afbeelding is een zelfgemaakte testplaceholder.' :
      'FICTIONAL TEST DATA. Not a historical event. The illustration is a test placeholder created for this repository.',
    image: 'test-placeholder.svg',
    imageCredit: { text: 'Original geometric test placeholder; no historical image. CC0.' },
    sources: [{ title: 'TEST FIXTURE — example URL, not historical evidence', url: 'https://example.com/' }],
    levels: {}
  };
  for (const level of LEVELS) {
    base.levels[level] = {
      title: base.title + ' — ' + level,
      text: nl ? 'DIT IS EEN TEST, GEEN GESCHIEDENIS. Noor heeft een blauwe doos. In de doos zit een rode bal. Noor zet de doos op een tafel. Deze fictieve tekst test alleen de weergave van niveau ' + level + '.' :
        'THIS IS A TEST, NOT HISTORY. Alex rings a green bell. A yellow bird sits on a chair. Alex puts the bell beside the chair. This fictional text only tests rendering at level ' + level + '.',
      moral: nl ? 'Zelfs een testdoos heeft meer inhoud dan een lege vergadering.' : 'Even a test bell knows when to stop a meeting.',
      quiz: nl ? [
        { question: 'Welke kleur heeft de doos?', options: ['Blauw', 'Geel', 'Groen', 'Wit'], correctIndex: 0 },
        { question: 'Wat zit in de doos?', options: ['Een boek', 'Een rode bal', 'Een klok', 'Een schoen'], correctIndex: 1 },
        { question: 'Waar zet Noor de doos?', options: ['In de tuin', 'Op de grond', 'Op een tafel', 'Op een stoel'], correctIndex: 2 }
      ] : [
        { question: 'What colour is the bell?', options: ['Green', 'Blue', 'Red', 'White'], correctIndex: 0 },
        { question: 'What sits on the chair?', options: ['A cat', 'A yellow bird', 'A book', 'A dog'], correctIndex: 1 },
        { question: 'Where does Alex put the bell?', options: ['In a box', 'On a roof', 'Beside the chair', 'Under a tree'], correctIndex: 2 }
      ]
    };
  }
  return base;
}
export async function addStory(root, code, date) {
  const path = join(root, 'stories', code, date);
  await mkdir(path, { recursive: true });
  await writeJson(join(path, 'story.json'), story(code, date));
  await writeFile(join(path, 'test-placeholder.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="#dbeafe"/><rect x="240" y="80" width="160" height="130" fill="#1d4ed8"/><text x="320" y="270" text-anchor="middle" font-family="sans-serif" font-size="24">TEST FIXTURE - NOT HISTORY</text></svg>\n');
}
export async function seed(root) {
  await mkdir(join(root, 'config'), { recursive: true });
  await writeJson(join(root, 'config/app.json'), config);
  await writeJson(join(root, 'config/telegram.json'), telegramMessage);
  for (const [code, name] of [['nl', 'Nederlands'], ['en', 'English']]) {
    await mkdir(join(root, 'stories', code), { recursive: true });
    await writeJson(join(root, 'stories', code, 'language.json'), { code, name, enabled: true });
  }
  for (const date of ['2026-12-04', '2026-12-07', '2099-12-31']) await addStory(root, 'nl', date);
  for (const date of ['2026-12-04', '2026-12-06', '2026-12-07']) await addStory(root, 'en', date);
}
