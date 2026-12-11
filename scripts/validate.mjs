export const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2'];

export function validateTelegramMessage(value, path = 'config/telegram.json') {
  shape(value, ['schemaVersion', 'messageTemplate', 'buttonLabel'], [], path);
  oneOf(value.schemaVersion, [1, 2], path + '.schemaVersion');
  text(value.messageTemplate, path + '.messageTemplate');
  text(value.buttonLabel, path + '.buttonLabel');
  if (value.messageTemplate.length > 4096) fail(path + '.messageTemplate', 'message exceeds 4096 characters');
  const pattern = value.schemaVersion === 2 ? /\{(?:date|languages)\}/g : /\{(?:languageName|date|title)\}/g;
  const literal = value.messageTemplate.replace(pattern, '');
  if (/[{}]/.test(literal)) fail(path + '.messageTemplate', 'unsupported or malformed template placeholder');
  if (value.schemaVersion === 2) {
    if (Object.hasOwn(value, 'storyTemplate')) fail(path + '.storyTemplate', 'not supported in compact notifications');
    if (!value.messageTemplate.includes('{languages}')) fail(path + '.messageTemplate', '{languages} is required');
  }
}

function fail(path, message) { throw new Error(path + ': ' + message); }
function object(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected object');
}
function shape(value, required, optional, path) {
  object(value, path);
  for (const key of required) if (!Object.hasOwn(value, key)) fail(path + '.' + key, 'required');
  // Unknown optional fields are ignored for forward-compatible extensions of version 1.
}
function text(value, path) {
  if (typeof value !== 'string' || !value.trim()) fail(path, 'expected nonempty string');
}
function oneOf(value, values, path) {
  if (!values.includes(value)) fail(path, 'expected one of ' + values.join(', '));
}
function boolean(value, path) { if (typeof value !== 'boolean') fail(path, 'expected boolean'); }
function integer(value, min, max, path) {
  if (!Number.isInteger(value) || value < min || value > max) fail(path, 'integer outside ' + min + '..' + max);
}
function url(value, path) {
  text(value, path);
  let parsed;
  try { parsed = new URL(value); } catch { fail(path, 'invalid URL'); }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) fail(path, 'expected public HTTP/HTTPS URL');
}
export function languageCode(value, path = 'language') {
  // ISO 639-1, not a closed list of product languages.
  if (typeof value !== 'string' || !/^[a-z]{2}$/.test(value) ||
      !ISO6391.has(value)) fail(path, 'expected ISO 639-1 language code');
}
const ISO6391 = new Set(('aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu').split(' '));
export function calendarDate(value, path = 'date') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.slice(0, 4) === '0000') fail(path, 'expected YYYY-MM-DD');
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) fail(path, 'invalid calendar date');
}
export function validateLanguage(value, code, path = 'language.json') {
  shape(value, ['code', 'name', 'enabled'], [], path);
  languageCode(value.code, path + '.code');
  if (value.code !== code) fail(path + '.code', 'does not match directory');
  text(value.name, path + '.name');
  boolean(value.enabled, path + '.enabled');
}
export function validateStory(value, code, date, path = 'story.json') {
  shape(value, ['schemaVersion', 'language', 'date', 'title', 'description', 'image', 'sources', 'levels'], ['imageCredit'], path);
  oneOf(value.schemaVersion, [1], path + '.schemaVersion');
  languageCode(value.language, path + '.language');
  calendarDate(value.date, path + '.date');
  if (value.language !== code || value.date !== date) fail(path, 'language/date does not match directory');
  for (const key of ['title', 'description', 'image']) text(value[key], path + '.' + key);
  // A single portable filename only: no URL, traversal, separators or drive letters.
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(webp|png|jpg|jpeg|gif|svg|avif)$/i.test(value.image)) fail(path + '.image', 'expected local image filename');
  if (Object.hasOwn(value, 'imageCredit')) {
    shape(value.imageCredit, ['text'], ['url'], path + '.imageCredit');
    text(value.imageCredit.text, path + '.imageCredit.text');
    if (Object.hasOwn(value.imageCredit, 'url')) url(value.imageCredit.url, path + '.imageCredit.url');
  }
  if (!Array.isArray(value.sources) || !value.sources.length) fail(path + '.sources', 'expected at least one source');
  value.sources.forEach((source, i) => {
    const p = path + '.sources[' + i + ']';
    shape(source, ['title', 'url'], [], p);
    text(source.title, p + '.title'); url(source.url, p + '.url');
  });
  shape(value.levels, LEVELS, [], path + '.levels');
  for (const level of LEVELS) {
    const p = path + '.levels.' + level;
    const entry = value.levels[level];
    shape(entry, ['title', 'text', 'moral', 'quiz'], [], p);
    for (const key of ['title', 'text', 'moral']) text(entry[key], p + '.' + key);
    if (!Array.isArray(entry.quiz) || entry.quiz.length !== 3) fail(p + '.quiz', 'expected exactly three questions');
    entry.quiz.forEach((question, i) => {
      const q = p + '.quiz[' + i + ']';
      shape(question, ['question', 'options', 'correctIndex'], [], q);
      text(question.question, q + '.question');
      if (!Array.isArray(question.options) || question.options.length !== 4) fail(q + '.options', 'expected exactly four options');
      question.options.forEach((option, j) => text(option, q + '.options[' + j + ']'));
      integer(question.correctIndex, 0, 3, q + '.correctIndex');
    });
  }
}
export function validateConfig(value, path = 'config/app.json') {
  shape(value, ['schemaVersion', 'app', 'learning', 'features', 'appearance', 'network', 'maintenance'], [], path);
  oneOf(value.schemaVersion, [1], path + '.schemaVersion');
  if (Object.hasOwn(value, 'content')) fail(path + '.content', 'obsolete hideFutureStories group is not supported');
  shape(value.app, ['name', 'defaultLocale'], [], path + '.app');
  text(value.app.name, path + '.app.name');
  oneOf(value.app.defaultLocale, ['en'], path + '.app.defaultLocale');
  shape(value.learning, ['availableLevels', 'defaultLevel'], [], path + '.learning');
  const levels = value.learning.availableLevels;
  if (!Array.isArray(levels) || levels.length !== 5 || new Set(levels).size !== 5 ||
      LEVELS.some(level => !levels.includes(level))) fail(path + '.learning.availableLevels', 'all five A0-B2 levels required');
  oneOf(value.learning.defaultLevel, ['A1'], path + '.learning.defaultLevel');
  const features = ['archive', 'quiz', 'pullToRefresh', 'sources', 'fontSizeControl'];
  shape(value.features, features, [], path + '.features');
  features.forEach(key => boolean(value.features[key], path + '.features.' + key));
  shape(value.appearance, ['theme', 'defaultFontSize', 'fontSizes'], [], path + '.appearance');
  oneOf(value.appearance.theme, ['auto', 'light', 'dark'], path + '.appearance.theme');
  oneOf(value.appearance.defaultFontSize, ['small', 'medium', 'large'], path + '.appearance.defaultFontSize');
  shape(value.appearance.fontSizes, ['small', 'medium', 'large'], [], path + '.appearance.fontSizes');
  const sizes = ['small', 'medium', 'large'].map(key => value.appearance.fontSizes[key]);
  if (sizes.some(size => typeof size !== 'number' || !Number.isFinite(size) || size < 12 || size > 32) ||
      !(sizes[0] < sizes[1] && sizes[1] < sizes[2])) fail(path + '.appearance.fontSizes', 'expected increasing sizes in 12..32');
  shape(value.network, ['requestTimeoutMs', 'retryAttempts'], [], path + '.network');
  integer(value.network.requestTimeoutMs, 1000, 60000, path + '.network.requestTimeoutMs');
  integer(value.network.retryAttempts, 0, 3, path + '.network.retryAttempts');
  shape(value.maintenance, ['enabled', 'message'], [], path + '.maintenance');
  boolean(value.maintenance.enabled, path + '.maintenance.enabled');
  text(value.maintenance.message, path + '.maintenance.message');
}
