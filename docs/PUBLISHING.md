# Publishing content on GitHub Pages

Repository: [voylenkong/de-geschiedenis-van-de-dag-content](https://github.com/voylenkong/de-geschiedenis-van-de-dag-content).
Content base: `https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/`.
Pages publication was verified on 8 December 2026; dated run evidence is in
[PAGES_ACCEPTANCE.md](PAGES_ACCEPTANCE.md) and [PAGES_ACCEPTANCE.json](PAGES_ACCEPTANCE.json).

## Hosting setup

Settings → Pages must use Source: GitHub Actions, with HTTPS enforced. Allow the
github-pages environment to deploy from main. The existing remote and repository
are already configured; these are setup requirements, not steps to repeat on every
content change. Settings are separate from the workflow and need checking if the
repository is transferred, renamed or its protection rules change.

This repository publishes data rather than an application page. There is no
index.html, Jekyll build or need for an SPA redirect. A 404 at the root does not mean
the data publication failed. Check [manifest.json](https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/manifest.json)
and [config/app.json](https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/config/app.json).
Use the full project path as the consumer base URL; do not resolve stories against
the github.io domain root.

## Routine publication

1. Update stories/images, language.json or config/app.json. Follow REQUIREMENTS.md
   and preserve source attribution. Published image replacements need a new filename.
   Telegram post wording and the button label are edited in config/telegram.json;
   see [message configuration](TELEGRAM_ANNOUNCEMENTS.md#edit-the-post-text-and-button).
2. Run npm run validate, npm test and npm run build with compatible Node.js.
3. Review the diff. Before committing, apply the secret-check Skill and run
   bash scripts/check-staged-secrets.sh against staged files. Preserve existing hooks.
4. Open a PR to protected main. Check the build/deploy run after merging
   and its github-pages deployment URL. PRs run checks without publication.
5. Verify the published snapshot against that run's artifact as described below.

The workflow validates every language, including disabled ones, runs tests, builds
one snapshot, uploads it and deploys in a separate dependent job. Any preliminary
failure blocks upload/deployment, leaving the previous site unchanged. A failure
after deployment is a different situation: inspect the deployed version and CDN
responses before deciding on recovery. There is no automatic HTTP rollback.

Only manifest.json, config/app.json, active-language story JSON and referenced
images are included. Scripts, tests, docs, language.json and repository internals
are excluded, as is publishing-only config/telegram.json. Invalid Telegram message
configuration blocks validation/build even if announcements are disabled. No backend,
npm dependencies or frontend rebuild is involved.

## Workflow maintenance

The workflow uses read-only repository access during build, disables persisted
checkout credentials, and grants pages:write/id-token:write only to deploy. The
optional post-deploy announce job alone receives contents:write for durable
announcement marker tags; it receives no Pages write permission. PRs
cannot deploy. The github-pages environment and needs:build dependency remain in
place. Concurrency serializes runs for a ref without cancelling active publication.
GitHub may replace a pending run with a newer pending run; this is not a queue of
every intermediate revision.

Direct Action references are pinned to verified official commit SHAs with version
comments. upload-pages-artifact uses v4, as in GitHub's current Pages guide.
Dependabot checks Actions weekly; review and test its proposed updates. Keep the
Node.js selection compatible with package.json. Pinning direct references does not
lock transitive references inside composite Actions. New workflow revisions need
an actual Actions run; local Node tests do not emulate GitHub's Actions runtime.

Artifacts are retained for seven days. Download the reference before it expires;
acceptance reports retain hashes but cannot reconstruct an expired artifact.

## HTTP and CDN verification

Download the github-pages artifact for the exact run. Extract its ZIP and the
contained artifact.tar to a directory with manifest.json at its root. Then run:

```sh
node scripts/verify-publication.mjs https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/ --dist /path/to/unpacked-artifact
```

The verifier requires HTTP 200, correct MIME, public CORS * and matching SHA-256 for
every expected resource. To check a specific consumer, add --origin with its exact
HTTP(S) origin. It sends cache:no-store, rejects redirects, has a ten-second timeout
per request and fails rather than retrying silently. For local use, change the
base URL and supply --origin matching FRONTEND_ORIGIN.

A fresh build has a new generatedAt and is not the reference for an older deployment.
A source comparison can check story/image bytes but must not be reported as a new
artifact acceptance. After removals, also request removed URLs and excluded source
paths; verifying expected assets alone does not establish their absence.

Pages was observed serving Cache-Control:max-age=600 and CORS *. The local server's
JSON Cache-Control:no-store is not Pages configuration. Do not add _headers files
expecting Pages to honor them. Client no-store does not guarantee CDN freshness.
If bytes are stale, repeat ordinary resource URLs with the same reference artifact
and record the first matching time and observed headers. Avoid cache-busting URLs:
they do not test what the application normally loads. Durations are observations
at an edge, not guarantees of global propagation or atomic multi-file reads.

## Controlled acceptance and recovery

All manual workflow_dispatch runs, including normal restoration, skip Telegram
announcements. Normal push deployments can announce when explicitly enabled;
see [Telegram setup and recovery](TELEGRAM_ANNOUNCEMENTS.md). Notification failure
leaves the successful Pages publication intact and reports a separate failed job.

workflow_dispatch accepts three modes. Push/PR builds always use normal.

| Mode | Behaviour |
| --- | --- |
| normal | Publish the generated snapshot from committed content |
| reject-disabled | Damage a runner-only disabled-language copy; validation must fail before upload |
| catalog | Publish a temporary derived catalog testing removal, disabling, renaming, an empty new language and a renamed image |

The helper and tests are tests/pages-acceptance.mjs and tests/pages-acceptance.test.mjs.
Production source files remain unchanged. The catalog mode changes publicly served
content: obtain explicit authorization, then run normal and verify restoration.
Do not repeat destructive acceptance checks during routine documentation reviews.
The existing report records their earlier execution. The image check changes a
filename while preserving image bytes; it does not establish changed-artwork caching.

For an unwanted successful publication, restore the intended sources and publish a
new checked snapshot from main. Verify the replacement artifact after propagation.
Do not bypass current validation by redeploying an old run.

## Pages practices and capacity

Serve consumer resources over HTTPS and keep the project path in URLs. Everything
published is public. Do not place credentials or private data in source content or
artifacts. Keep images reasonably sized and monitor repository/site growth as the
archive expands: GitHub documents a 1 GB published-site limit, a recommended 1 GB
source-repository limit, a soft 100 GB/month bandwidth limit and a ten-minute
Pages deployment timeout. The ten-builds/hour soft limit does not apply to custom
Actions publication. These are hosting limits, not new content schema constraints.

Checked against official guidance on 8 December 2026:

- [Custom Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [Secure use of Actions](https://docs.github.com/en/actions/reference/security/secure-use)
- [Dependabot for Actions](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/secure-your-dependencies/auto-update-actions)
- [Enforce HTTPS](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https)
- [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
