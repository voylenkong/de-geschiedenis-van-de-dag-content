# History of the Day — Content Repository

Static stories, images, language metadata and administrative configuration for
History of the Day, published independently through GitHub Pages. The frontend and
authoring Skill are maintained separately. There is no application backend here.

## Published content

Content base URL: `https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/`.
Keep the repository path when constructing resource URLs.

| Resource | Published URL |
| --- | --- |
| Catalog | [manifest.json](https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/manifest.json) |
| Configuration | [config/app.json](https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/config/app.json) |
| Example edition | [English, 8 December 2026](https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/stories/en/2026-12-08/story.json) |
| Example image | [English edition image](https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/stories/en/2026-12-08/image.webp) |

This is a data host. The base URL has no index.html and may return 404; use the
resource URLs above to check publication. Documentation is read on GitHub, not Pages.

The corpus as of 9 December 2026 has eight editions: nl on 4–9 December and en on 8–9 December.
Use the manifest for the current catalog rather than maintaining a manual date list.
Each edition includes all five levels A0–B2, three questions per level, four options
per question, sources and a separate image. Dates do not advance automatically.

## Editing content

- Store language metadata at `stories/<code>/language.json`: code, native name, enabled.
- Store each edition at `stories/<code>/<YYYY-MM-DD>/story.json` with its referenced image beside it.
- Use lowercase assigned ISO 639-1 codes and valid calendar dates matching the JSON.
- Preserve source links and required image attribution. Synthetic fixtures belong in tests/.
- Change administrative settings in `config/app.json`; Skill deliveries change stories/.
- Validate before publishing. Any invalid edition, including one in a disabled language,
  or invalid configuration blocks the whole publication.
- Replace a published image with a new filename and update image. The Skill's fixed
  image.webp rule is a known compatibility constraint; see the report below.

Generation preserves story JSON and image bytes. Structural validation does not
establish historical accuracy, CEFR quality, external-link availability or reuse rights.

## Local commands

Use Node.js matching package.json engines: `^22.22.2 || ^24.15.0 || >=26.0.0`.
There are no npm dependencies; npm install/ci is unnecessary. Use npm.cmd instead
of npm in Windows PowerShell if execution policy blocks npm.ps1.

| Command | Purpose |
| --- | --- |
| `npm run validate` | Validate all input without changing dist |
| `npm test` | Run isolated validation, generation, HTTP and acceptance-mode tests |
| `npm run build` | Validate and generate the complete dist snapshot |
| `npm run dev` | Build and serve dist on 127.0.0.1:8080 |

The local server defaults to CORS origin `http://127.0.0.1:5173`. Set
FRONTEND_ORIGIN to the actual consuming HTTP(S) origin, without a trailing slash.
Set PORT to change the content port. Stop with Ctrl+C. There is no watcher: run
npm run build in another terminal after edits. Failed validation preserves the
previous output. Generated dist, temporary .dist-* output and local settings are ignored.
JSON uses LF line endings through .gitattributes so Windows and Linux source-byte
comparisons agree. Story JSON and images are copied without reformatting.

For the separate application, set VITE_CONTENT_BASE_URL to the content base URL
(local or Pages). A project Pages URL includes the repository path. Restart the
frontend development server after changing its environment.

## Publication and verification

Pull requests to main validate, test and build without deployment. Pushes to main
publish one checked snapshot through GitHub Actions; manual runs default to normal
publication. Only config/app.json, manifest.json, active-language story JSON and
referenced images are deployed. Source code, language.json and docs are excluded.
Do not edit or commit the generated manifest.

The workflow uses separate build/deploy jobs, restricted permissions, the
github-pages environment and serialized publications without cancelling an active
run. Direct Action references are pinned to full commit SHAs; Dependabot proposes
weekly updates. Review its PRs before merging. Changes to the workflow require a
successful Actions run to establish target-host compatibility.

Pages currently serves public CORS `*` and Cache-Control: max-age=600. The local
server's JSON no-store response header does not configure Pages. JSON consumers
request cache: no-store; CDN propagation can still delay updates. Image replacements
use a new URL. Verify against the exact run's artifact, not a fresh local build:

```sh
node scripts/verify-publication.mjs https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/ --dist /path/to/unpacked-artifact
```

Without --origin the verifier requires public CORS `*`. Use --origin for a specific
consumer origin. For local checks, use the local base URL, matching origin and dist.
The verifier checks every expected file's HTTP status, MIME, CORS and exact bytes;
it records observed headers and durations. It does not deploy or configure headers.

## Optional Telegram announcements

After successful normal main push deployments, the optional announcement job can
post one daily message containing only that date's newly published stories. It verifies Pages content, skips docs-only
changes and manual acceptance/restoration runs, and prevents duplicate sends using
durable channel/date markers. First activation baselines the existing archive
without sending old stories. No secrets or announcement state are published on Pages.

Configure the bot/channel secrets and app URL/time zone, then enable the repository
variable as described in [Telegram setup and recovery](docs/TELEGRAM_ANNOUNCEMENTS.md).
Edit [config/telegram.json](config/telegram.json) to change messageTemplate and
buttonLabel. These are the only settings besides schemaVersion. Version 2 supports
{date} and required {languages}, without flags, titles or per-story templates;
use JSON \n escapes for newlines.
Previous dates are never caught up in today's announcement. A daily claim prevents
reruns and later same-day publications from adding another post. Legacy per-story
claims remain respected. This publishing-only file is validated but excluded
from Pages output. Template-only changes apply to future posts without sending one.
An uncertain send is not retried automatically: preserving its marker prevents
duplicates but may require checking the channel for a missing post. Local tests
do not establish live Telegram delivery. The feature is disabled by default.
For bot/channel permission problems, run **Check Telegram configuration** from
Actions on main. This read-only diagnostic does not send posts or change tracking tags.

## Documentation and evidence

- [Requirements](REQUIREMENTS.md): content contracts and acceptance criteria.
- [Publishing guide](docs/PUBLISHING.md): setup, routine publication, verification and recovery.
- [Telegram announcements](docs/TELEGRAM_ANNOUNCEMENTS.md): configuration, baseline, duplicate prevention and recovery.
- [Pages acceptance](docs/PAGES_ACCEPTANCE.md): dated run evidence, live links and CDN limits.
- [Content compatibility](docs/CONTENT_COMPATIBILITY.md): corpus audit and remaining Skill differences.
- [Agent instructions](AGENTS.md): repository workflow and checks.

Pages acceptance was recorded on 8 December 2026 for six editions and 36 passing
tests. Historical evidence describes its exact runs; it is not proof of every
later deployment. Frontend deployment and physical Telegram acceptance belong to
the separate application repository.

## Git checks

For a new clone, enable the tracked hook with
`git config --local core.hooksPath .githooks`, preserving existing custom hooks
when integrating. Before every commit, read and apply
[pre-commit-secret-check](.agents/skills/pre-commit-secret-check/SKILL.md) and run
`bash scripts/check-staged-secrets.sh` from the root (Git Bash on Windows).
A failed check blocks the commit. Public data and examples must contain no secrets.

## Dependency maintenance

[Dependabot](.github/dependabot.yml) checks GitHub Actions every Monday at
09:00 Europe/Amsterdam. Minor and patch updates are grouped; major updates remain
individual PRs. Ordinary version updates are limited to three open PRs at a time.
This repository has no npm dependencies, so npm version updates are not configured.

Dependabot alerts and automated security fixes are enabled in repository settings.
Security fixes are handled separately from the weekly version-update group and
have a separate GitHub PR limit. Automerge is disabled: review and merge updates
manually after the existing PR checks pass. Merging into main runs the normal
content publication workflow and any enabled Telegram announcements.
