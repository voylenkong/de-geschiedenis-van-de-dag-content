# History of the Day — Content Repository

Static content and publication tooling for History of the Day. This repository
contains Skill-authored story editions, images, language metadata and administrative
configuration. The frontend and authoring Skill are maintained separately.

Content is validated and published independently of the frontend. The application
loads it over HTTP; adding stories or changing configuration does not require a
frontend rebuild. There is no application backend or database.

- [Requirements](REQUIREMENTS.md): content scope, data contracts and publication requirements.
- [Agent instructions](AGENTS.md): repository workflow and mandatory Git checks.
- [Content compatibility](docs/CONTENT_COMPATIBILITY.md): current corpus audit and
  differences between the Skill and application contracts.
- [Publishing guide](docs/PUBLISHING.md): GitHub Actions/Pages setup, HTTP verification
  and completed cloud acceptance evidence.

## Runtime and dependencies

Use Node.js compatible with package.json engines:
`^22.22.2 || ^24.15.0 || >=26.0.0`.

Verified locally on 8 December 2026: Node.js 26.14.0 and npm 11.21.3. The prepared
GitHub Actions workflow selects Node.js 24.15.0.

There are no npm dependencies. Validators, generator, tests, HTTP server and
publication verifier use standard Node.js APIs. No npm install/ci step is needed
for the existing commands. package-lock.json is tracked alongside package.json.

Activate a compatible Node.js version before running the commands. In Windows
PowerShell, use npm.cmd to avoid depending on npm.ps1 execution policy.

## Commands

Run from this repository's root:

| Command | Purpose |
| --- | --- |
| npm run validate | Validate configuration and every story without replacing dist |
| npm test | Run Node.js unit and HTTP integration tests using controlled temporary datasets |
| npm run build | Validate all input and generate the complete dist snapshot |
| npm run dev | Validate/build, then start the local static HTTP server |

Use the npm.cmd equivalent in Windows PowerShell. There are no frontend build,
type-check or lint scripts in this repository.

## Local startup

For a frontend running at http://127.0.0.1:5174:

~~~powershell
node --version
npm.cmd --version
npm.cmd run validate
npm.cmd test
$env:FRONTEND_ORIGIN = 'http://127.0.0.1:5174'
npm.cmd run dev
~~~

The server builds dist on startup, then listens only on 127.0.0.1:8080. Stop it with
Ctrl+C. An occupied port causes an error; do not terminate an unrelated process.

To choose another content port or frontend origin, set environment variables
before starting the server:

~~~powershell
$env:PORT = '8081'
$env:FRONTEND_ORIGIN = 'http://127.0.0.1:5173'
npm.cmd run dev
~~~

PORT defaults to 8080. FRONTEND_ORIGIN defaults to http://127.0.0.1:5173 and must be
one exact HTTP(S) origin without a trailing slash. localhost and 127.0.0.1 are
different origins, as are different ports. Changing FRONTEND_ORIGIN requires
restarting the content server.

The server supports GET, HEAD and OPTIONS. It serves only public output, excluding
source files and .git. This is a local development server, not a production backend.

There is no watcher or content polling. After editing configuration or stories,
run this in a second terminal to update a running server's files:

~~~powershell
npm.cmd run build
~~~

The generator validates all input before replacing dist. Validation failure leaves
the previous dist available. Successful generation prepares a staging directory and
restores previous output if the replacement rename fails. This local behaviour is
not evidence of an atomic GitHub Pages deployment.

## Resource URLs and frontend connection

Available resource examples for the default content port and current corpus:

~~~text
http://127.0.0.1:8080/config/app.json
http://127.0.0.1:8080/manifest.json
http://127.0.0.1:8080/stories/en/2026-12-08/story.json
http://127.0.0.1:8080/stories/en/2026-12-08/image.webp
~~~

Set this in the separate frontend repository's .env.local:

~~~dotenv
VITE_CONTENT_BASE_URL=http://127.0.0.1:8080
~~~

Use the actual content port. Restart Vite after changing its environment. Configure
FRONTEND_ORIGIN on the content server to match the actual frontend URL.

The frontend already loads configuration, manifest and stories through HTTP.
Local MVP checks do not establish public frontend or physical Telegram operation.

The local server returns JSON with Cache-Control: no-store and images with
public, max-age=3600. Replacing a published image requires a new filename and an
updated image field. The Skill's fixed image.webp convention is a known contract
difference; see the compatibility report rather than silently changing a contract.
Never put secrets in public JSON or environment examples.

## Source files and generated output

| Path | Purpose |
| --- | --- |
| `config/app.json` | Administrative settings; application name is History of the Day |
| `stories/<code>/language.json` | Native language name, ISO 639-1 code and availability |
| `stories/<code>/<date>/story.json` | One edition with all five levels and quizzes |
| `stories/<code>/<date>/<image>` | Separate image referenced by JSON; current editions use image.webp |
| `scripts/validate.mjs` | Structural validation |
| `scripts/generate-manifest.mjs` | Validate every language and generate dist |
| `scripts/serve.mjs` | Local HTTP server with CORS |
| `scripts/verify-publication.mjs` | Verify public snapshot bytes, HTTP status, MIME and CORS |
| `tests/` | Tests and synthetic fixtures for isolated temporary datasets |
| `.github/workflows/publish.yml` | Validation, artifact generation and gated Pages deployment |
| `docs/` | Compatibility evidence and publication instructions |

Generated dist, its manifest, temporary .dist-* directories, local IDE settings and
private environment files are ignored by Git. Keep the shared hook, secret-check
Skill/scripts, workflow, source content and documentation tracked.

Every language is validated, including disabled ones. Any invalid configuration,
story or required image blocks the whole build. The manifest is regenerated
completely with active languages and sorted dates, reflecting additions, deletions,
renaming and enabled changes. It does not duplicate story texts or image metadata.
The ISO 639-1 registry validates codes; it is not a hardcoded product language list.

Public dist contains only config/app.json, manifest.json, story JSON and referenced
images for active languages. language.json, scripts, workflows, README, tests and
internal documents are not copied into it.

## Current content snapshot

As audited on 8 December 2026:

| Language | Edition dates | Count |
| --- | --- | ---: |
| nl | 2026-12-04 through 2026-12-08 | 5 |
| en | 2026-12-08 | 1 |

These six editions are Skill output, not the former fictional test stories. Each
has an image.webp, five adaptations A0–B2, three questions per level, four options
per question and a correctIndex. Synthetic fixtures remain separate in tests/ and
are never used as production stories.

Edition dates are fixed; they do not automatically move to today. The application
may show an empty today feed on a date with no edition. It does not generate stories
or substitute yesterday's content. Future editions may be present in the manifest;
the frontend hides them until their local date.

The recorded audit covers structural compatibility and preservation of source
files, not a new verification of historical accuracy, CEFR quality, reuse rights
or external-link availability. See the compatibility report for its exact scope.

## Independent publication and HTTP verification

The workflow publishes independently: validate → test → build → one Pages artifact →
a separate deployment. Pull requests run checks only. Deployment from main depends
on successful checks; failed preliminary validation does not invoke deployment or
clear the existing site. Preservation of previous published bytes was verified on actual Pages in the
controlled rejection run; see the acceptance report.

The repository is public and Pages is configured for GitHub Actions. Content is
available at https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/.
[The manifest](https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/manifest.json)
and configuration are public assets; the base URL is not the frontend application.
See [publication instructions](docs/PUBLISHING.md) and
[completed target-host acceptance](docs/PAGES_ACCEPTANCE.md).

For the running local server configured for frontend origin 5174:

~~~powershell
node scripts/verify-publication.mjs http://127.0.0.1:8080 --origin http://127.0.0.1:5174
~~~

Use the actual origin and port. The script compares all public resources with the
local dist and fails on HTTP, MIME, CORS or byte mismatches. JSON output records
SHA-256, request durations and observed Cache-Control/Age headers. It does not
configure server headers or perform deployment/rollback.

For Pages, use --dist pointing to the unpacked artifact of the exact Actions run.
A newly generated local dist has another generatedAt and is not that run's reference.
Client no-store does not guarantee immediate CDN freshness, and the local server's
response headers are not configuration for GitHub Pages. Full setup and cloud
acceptance steps are in docs/PUBLISHING.md.

## Verification status

Rechecked on 8 December 2026 using Node.js 26.14.0 and npm 11.21.3:

- npm run validate: six current editions, two active languages, successful.
- npm test: 36 passed, 0 failed, 0 skipped, including controlled Pages acceptance modes.

Tests cover valid/damaged content, configuration and path checks, quiz boundaries,
missing images, disabled-language failures, manifest regeneration, new languages,
output preservation, CLI failures, HTTP methods/CORS/filesystem isolation, snapshot
comparison and image replacement. They use controlled temporary data and servers,
not destructive changes to real editions.

The compatibility audit additionally checked the current six editions through the
generator and actual frontend HTTP client in a temporary snapshot: 30 adaptations
and 90 questions. Its evidence is in docs/CONTENT_COMPATIBILITY.md.

Iteration 13 completed on 8 December 2026. GitHub Actions passed all 36 tests,
built and published the content. HTTPS/MIME/CORS, exact artifact bytes, catalog
changes, filename-based image replacement, rejection and restoration were checked
on Pages. Observed response Cache-Control was max-age=600; client JSON requests
used no-store. These checks cover content T-02/T-03, not deployment of the frontend
or physical Telegram. Detailed evidence: docs/PAGES_ACCEPTANCE.md.

## Git hook and secret checks

Read AGENTS.md before working in the repository. For each new clone, enable the
tracked hook, preserving any existing hook configuration when integrating it:

~~~powershell
git config --local core.hooksPath .githooks
~~~

Do not blindly overwrite an existing custom hook configuration or remove other checks.

Before every Git commit, read and apply
[pre-commit-secret-check](.agents/skills/pre-commit-secret-check/SKILL.md).
Run `bash scripts/check-staged-secrets.sh` from the repository root and proceed
only if it succeeds. Never bypass a failed check. Use Git Bash on Windows.
