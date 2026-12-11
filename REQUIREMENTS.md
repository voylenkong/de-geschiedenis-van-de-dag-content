# History of the Day — Content Repository requirements

Last updated: 11 December 2026.

## 1. Scope

This repository owns static stories, images, language metadata, administrative
configuration, structural validation, manifest generation and content publication.
The frontend and authoring Skill are maintained separately. Frontend screens,
navigation, preferences, storage, visual design and Telegram Mini App integration
are outside this repository's requirements. Post-deployment channel announcements
are part of content publication tooling. Consumer details below explain public data fields
and compatibility obligations only.

This scope follows the request to keep this project relevant to content. It does
not change the agreed version 1 data contracts or the separate application's behaviour.

## 2. Content and editorial responsibility

Initial languages are nl/en. Discover additional languages from their directories,
not a manual catalog. Each language/date has one independent edition; editions in
different languages are not necessarily translations. Every edition includes A0,
A1, A2, B1 and B2, an image, sources and quizzes.

The existing Skill authors stories outside this repository. Prefer unusual and
funny historical stories connected to the language's culture, with a humorous moral
from a modern perspective and a 3–5 minute reading guideline per adaptation.
The Skill owns historical accuracy, editorial quality, sources, image rights and
attribution. Content CI checks structure; it does not establish historical truth,
CEFR quality, rights or external-source availability. Skill deliveries change
stories/, preserving administrative configuration and language enabled states.

## 3. Independent static publication

Content and the application publish independently. The application reads public
files over HTTP; content changes do not require a frontend rebuild. There is no
application backend, database or administration panel here. Administration uses
files and GitHub. Repository addresses are deployment configuration.

Publish a complete validated snapshot. Do not maintain a manual manifest, use
GitHub API directory discovery, or embed stories in the frontend. Future editions
are valid content; their visibility is the consumer's responsibility.

## 4. Tooling and repository boundaries

Use JavaScript ES modules, npm and standard Node.js APIs without npm dependencies.
Node.js compatibility is defined by package.json engines. Commands are npm run
validate, npm test, npm run build and npm run dev. The local loopback HTTP server
is a content development tool. Tests use controlled synthetic fixtures separately
from production editions. Generated dist and manifest files are not tracked.

Keep instructions, tests and documentation relevant to authoring compatibility,
content contracts, validation, local HTTP delivery and publication. Keep private
settings and credentials out of public content and examples.

## 5. Content Repository structure

```text
history-of-the-day-content/
├── config/app.json
├── stories/
│   ├── nl/
│   │   ├── language.json
│   │   └── 2026-12-04/
│   │       ├── story.json
│   │       └── image.webp
│   └── <language-code>/
│       ├── language.json
│       └── <YYYY-MM-DD>/
│           ├── story.json
│           └── <image-file>
├── scripts/generate-manifest.mjs
└── .github/workflows/publish.yml
```

The root name and dates above are illustrative. Language codes are lowercase assigned
ISO 639-1 codes and match directories. Dates are valid calendar dates in `YYYY-MM-DD`.
All five levels share one `story.json`. The separate image is beside it; its name
comes from `image`, with `image.webp` an example in the application contract.
Generate `manifest.json` during publication; do not maintain it in source control.

Adding a directory with `language.json` makes the language discoverable in Settings;
`enabled` controls availability. Renaming updates the label. Story additions/deletions
appear after publication and client refresh. The frontend has no fixed language list.

## 6. Data contracts

### 6.1. language.json

```json
{ "code": "nl", "name": "Nederlands", "enabled": true }
```

All fields are required: `code` and `name` are strings, `enabled` is boolean. Use the
native language name. Do not add country flags, sorting priorities or level lists.

### 6.2. story.json

| Field | Type and purpose |
| --- | --- |
| schemaVersion | Integer contract version; MVP supports 1 |
| language | String language code |
| date | YYYY-MM-DD string |
| title | String, overall edition title |
| description | String, historical context and image description |
| image | String, image filename |
| imageCredit | Optional object: required text, optional url |
| sources | Nonempty array of `{ "title": string, "url": string }` objects |
| levels | Object with all keys A0, A1, A2, B1 and B2 |

All fields except `imageCredit` are required.
Titles, description, text, moral, question/option strings and source titles must
be nonempty. Source URLs and optional credit URLs must be HTTP/HTTPS without
embedded credentials. image is a single safe local filename (no paths or URLs),
with a webp, png, jpg, jpeg, gif, svg or avif extension. Required attribution must
be preserved; optional imageCredit requires nonempty text when present.

```typescript
interface StoryLevel {
  title: string;
  text: string;
  moral: string;
  quiz: [QuizQuestion, QuizQuestion, QuizQuestion];
}
interface QuizQuestion {
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
}
```

`imageCredit` is optional for older-content compatibility. For new stories, the
Skill supplies it when attribution is required. Check compatibility with the
Skill's source contract separately. Do not silently relax its stricter URL, field
or option-uniqueness rules; see docs/CONTENT_COMPATIBILITY.md.

### 6.3. manifest.json

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-07T08:00:00Z",
  "languages": [
    { "code": "nl", "name": "Nederlands", "dates": ["2026-12-04", "2026-12-05"] }
  ]
}
```

The manifest contains the version, generation timestamp and active languages only,
with codes, names and dates. It does not duplicate titles, images, descriptions or
levels. Regenerate it entirely from `stories/`, reflecting removals. Future dates
are allowed; the client restricts visibility.

### 6.4. Resource addresses

```text
<contentBaseUrl>/config/app.json
<contentBaseUrl>/manifest.json
<contentBaseUrl>/stories/<language>/<date>/story.json
<contentBaseUrl>/stories/<language>/<date>/<image>
```

Set the base URL with `VITE_CONTENT_BASE_URL`; the local HTTP server uses the same contract.

## 7. Administrative configuration — Q-05, Q-07, Q-08

Administrators change `config/app.json` through GitHub, with history and rollback;
there is no separate panel. language.json controls language name/availability,
files and manifest determine stories, users own preferences, and the developer's
environment determines the content URL.

### 7.1. app.json version 1 schema

All groups and fields shown below are required. These are the agreed initial values.

```json
{
  "schemaVersion": 1,
  "app": { "name": "History of the Day", "defaultLocale": "en" },
  "learning": {
    "availableLevels": ["A0", "A1", "A2", "B1", "B2"],
    "defaultLevel": "A1"
  },
  "features": {
    "archive": true,
    "quiz": true,
    "pullToRefresh": true,
    "sources": true,
    "fontSizeControl": true
  },
  "appearance": {
    "theme": "auto",
    "defaultFontSize": "medium",
    "fontSizes": { "small": 14, "medium": 16, "large": 20 }
  },
  "network": { "requestTimeoutMs": 10000, "retryAttempts": 2 },
  "maintenance": {
    "enabled": false,
    "message": "The application is temporarily unavailable."
  }
}
```

Runtime validation rules:

- `schemaVersion` is integer 1; `app.name` is nonempty; `defaultLocale` is only `en`.
- `availableLevels` contains all five A0–B2 levels without duplicates/omissions;
  `defaultLevel` is A1. Administrative level restriction is prohibited.
- Feature flags and `maintenance.enabled` are boolean.
- Theme is `auto`, `light` or `dark`. In Telegram its theme takes priority; outside Telegram, auto follows the system theme.
- All three font options are required. Sizes are numbers from 12 to 32 px, strictly
  small < medium < large. `defaultFontSize` is one of these, initially medium.
- `requestTimeoutMs` is an integer 1000–60000, initially 10000. `retryAttempts` is
  an integer 0–3, initially 2 retries after the first request.
- The first configuration request, before remote settings are available, uses
  fixed bootstrap values of 10000 ms and 2 retries.
- `maintenance.message` is nonempty plain text.
- Reject invalid configuration as a whole.

The `content` group with `hideFutureStories` was removed: future hiding is
unconditional. Configuration does not change question/option counts, scoring,
navigation, component structure or supported contract versions.

### 7.2. Configuration meaning and responsibility

Public configuration contains no secrets or credentials. Validate it as a whole
before publication. Feature flags describe the separate application's available
archive, quiz, refresh, historical-source and font-control features; they do not
remove content fields or change this repository's validation rules. In particular,
sources=false never permits removing required image attribution.

Appearance fields configure the consumer's presentation, network fields configure
its requests, and maintenance supplies an enabled flag and a plain-text message.
The application owns loading, applying these values and its user-facing states.

## 8. Validation and publication — Q-14

Validate all stories in `stories/`, including disabled languages, and administrative
configuration.

| Object | Check |
| --- | --- |
| JSON | Valid structure and supported version |
| language.code | Agreement with directory |
| Date | Valid calendar date in YYYY-MM-DD |
| story.language and story.date | Agreement with paths |
| Image | Referenced file exists |
| Sources | At least one, nonempty title, valid public HTTP/HTTPS URLs |
| Levels | All A0–B2 |
| Title, text, moral | Nonempty |
| Quiz per level | Exactly three questions |
| Options per question | Exactly four |
| correctIndex | Integer 0–3 |
| app.json | Section 7 schema |

Any invalid story/configuration fails the entire publication; the previous
publication must remain available. Do not skip damaged stories. The client also
validates runtime data; TypeScript models do not replace this. The Skill owns
historical accuracy and actual source-link availability, not frontend or CI/CD.

Process: scan `stories/` and `language.json`, determine active languages/dates,
validate all data/images, regenerate the manifest completely, and deploy one
snapshot after successful checks. JavaScript and standard Node.js capabilities
are sufficient for generation. The manifest includes active languages only.

Public output contains config/app.json, manifest.json, story JSON and referenced
images. Scripts, workflows, README and language.json are not needed by the client
and are excluded from the generated public snapshot. Keep generated output out of Git.

The workflow checks pull requests and publishes only from main after successful
validation, tests and generation. Pages publication and controlled failure/catalog
checks were verified on 8 December 2026; see docs/PAGES_ACCEPTANCE.md.

## 9. Schema compatibility

Configuration, manifest and stories have independent versions; version 1 is
supported. Reject unsupported versions. Compatible optional extensions do not
require a version bump. Changes to required fields, types or meaning require an
agreed new version. Update validators and the generator for a transition, publish
a client supporting both versions first, then publish the new content. Do not
silently change the separate Skill contract to make an import pass validation.

## 10. HTTP delivery

Serve JSON and referenced images with correct MIME types and CORS for the consuming
origin. The local server returns JSON with Cache-Control: no-store and images with
public, max-age=3600. Client requests use no-store for JSON; this is not a guarantee
of immediate CDN freshness. Replace published images with new filenames and update
the image field. See docs/CONTENT_COMPATIBILITY.md for the Skill's fixed-filename
constraint; do not silently alter either contract.

Verify publication bytes against the exact deployed artifact, not a fresh local
build with a different generatedAt. See docs/PUBLISHING.md for setup, verification
and recovery. Local rollback tests do not establish Pages deployment guarantees.

## 11. Content acceptance criteria

- Every edition and configuration satisfies sections 5–8, including disabled languages.
- Any invalid input blocks the whole publication; previous valid output is preserved.
- Manifest regeneration reflects additions, deletions, language names and enabled states.
- New valid languages require data changes only; manifest contains active languages only.
- The snapshot contains only configuration, manifest, story JSON and referenced images.
- Source scripts, language.json, tests and internal documentation are excluded from output.
- Pull requests validate/test/build without deployment; main publication requires all checks.
- HTTP verification checks exact bytes, MIME and CORS; target CDN checks remain separate.
- Story content, attribution and sources survive generation without silent normalization.

## 12. Verification evidence

Dated corpus evidence and remaining Skill differences are in
[CONTENT_COMPATIBILITY.md](docs/CONTENT_COMPATIBILITY.md). Publication setup and
local/cloud evidence are in [PUBLISHING.md](docs/PUBLISHING.md). Reports apply to
their recorded snapshots and do not establish correctness of later revisions.

## 13. Content technical checks

- **T-01:** Structural compatibility of the six audited editions was checked on
  8 December 2026. Remaining Skill contract differences and editorial limitations
  are recorded in the compatibility report.
- **T-02 — content complete, 8 December 2026:** Tooling is defined in package.json.
  The repository is public, origin is configured and GitHub Actions publishes through
  Pages at https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/.
- **T-03 — content complete for recorded checks, 8 December 2026:** Exact artifact
  bytes, HTTPS/MIME/CORS, no-store JSON requests, observed CDN headers, catalog
  changes, a new image filename, rejection and restoration were checked on Pages.
  See docs/PAGES_ACCEPTANCE.md for run links and propagation limits.

T-04 concerns the separate application's physical Telegram integration and is not
a Content Repository acceptance check. Mini App implementation is not required here.

## 14. Telegram publication announcements — approved 9 December 2026

- The optional announcement job runs only after a successful normal main push
  deployment. PRs, failed/skipped deployments and all manual acceptance/restoration
  deployments must not announce. Enablement is explicit repository configuration.
- First activation records the currently deployed active-language archive as its
  baseline, without backfilling posts. This baseline includes editions first
  deployed in that activation run. Later content-changing deployments may announce
  that day's editions outside the baseline, grouped into at most one channel message
  per date. This supersedes per-edition sends and backlog catch-up as of 11 December.
- The daily announcement identity is the configured channel/date. Corrections,
  image replacements, removals, new languages later in the day and workflow reruns
  do not generate another post once that date has been reserved.
  Documentation/configuration-only pushes must not post, including delayed backlog.
- Only active-language editions whose date equals today in the configured publication
  time zone are eligible. Never include missed earlier dates, including after a failed
  send. There is no scheduler; future editions require a content-changing deployment
  on their own date. Later same-day editions do not trigger extra posts or edits.
- Verify the exact deployed manifest generation/catalog and candidate story/image
  bytes over ordinary Pages URLs before claiming or posting. Bounded read-only
  retries permit CDN propagation; verification failure sends nothing.
- Publish one plain-text daily channel post using config/telegram.json. Version 2
  contains only schemaVersion, nonempty messageTemplate and nonempty buttonLabel.
  messageTemplate supports {date} and required {languages}. {languages} is generated
  from included stories as sorted unique uppercase ISO codes. All substitution is
  single-pass data insertion. Per-story template fields and detailed-list placeholders
  are rejected in version 2. The default includes
  one date header, "New stories are ready to read. (EN, NL)" with dynamic codes,
  and one Read stories button. Do not include flags or titles in compact posts.
  Keep transitional version 1 support by rendering its per-story template for each
  current-date edition inside a single message; do not silently rewrite custom wording.
  Unknown or malformed placeholders fail validation. The template and rendered
  message must not exceed 4096 characters; render every candidate before reserving
  the single daily send claim. The label is literal text and the button URL remains the configured
  HTTPS application URL. No executable expressions or markup modes are added.
- Validate this publishing-only configuration in validate/build and before sending,
  including when notifications are disabled. Exclude it from public Pages output.
  Editing only its text/label changes future messages without triggering or
  duplicating a post. Public story/app/manifest contracts remain unchanged.
- Persist claims outside public assets using atomic repository Git references,
  scoped to channel and date. Reserve before Telegram dispatch, with no automatic
  Telegram retry. This is at-most-once dispatch, not exactly-once delivery: interruption
  after reservation or an uncertain response can leave a missing message, requiring
  manual reconciliation. Never automatically delete a claim to retry a send. Preserve
  old per-edition tags: any old claim for the current date suppresses regrouping that
  date, preventing duplicate sends during migration. Do not edit existing channel
  posts as part of automatic migration.
- Secrets stay in GitHub Actions secrets; only the announcement job gets repository
  write permission for its markers. Build/deploy permissions and main protection
  remain intact. Notification failure does not roll back a successful publication.
- Before reserving eligible sends, check bot identity, destination channel type and
  administrator Post Messages permission using read-only Telegram API methods.
  Provide a manual main-only diagnostic workflow that defaults to checks without
  posting, tracking markers or deployment. An explicitly authorized send_test=true
  dispatch may send one clearly labeled diagnostic post using the configured template
  and app button; workflow reruns cannot resend it, and story tags remain unchanged.
  Errors report method/status/API codes and
  recognized safe reasons, never raw response descriptions, tokens or request URLs.

Setup and recovery are documented in [TELEGRAM_ANNOUNCEMENTS.md](docs/TELEGRAM_ANNOUNCEMENTS.md).
Local tests use synthetic histories and mocked GitHub/Pages/Telegram responses.
Live channel delivery and marker permissions must be checked after configuration;
existing Pages acceptance does not establish Telegram acceptance.
