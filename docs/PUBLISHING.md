# Independent content publication

GitHub Pages publication and iteration 13 acceptance completed on 8 December 2026.
Repository: https://github.com/voylenkong/de-geschiedenis-van-de-dag-content.
Public content base: https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/.
The repository was made public with explicit user approval; origin and the workflow
build source are configured. HTTPS is enforced.

The normal snapshot contains six Skill editions: five nl editions from 4–8 December
and one en edition dated 8 December 2026. Synthetic test data remains separate in
tests/. Frontend deployment is outside this workflow.

[Content audit](CONTENT_COMPATIBILITY.md) · [Completed Pages acceptance](PAGES_ACCEPTANCE.md).

## Workflow behaviour

`.github/workflows/publish.yml` runs for pull requests targeting main, pushes to
main, and manual workflow_dispatch events. The build job runs existing commands:

~~~sh
npm run validate
npm test
npm run build
~~~

CI uses Node.js 24.15.0, compatible with engines. Local checks used 26.14.0.
There are no dependencies; npm install/ci and package updates are unnecessary.
Checkout enables the tracked hook for a new clone and preserves any existing
hook configuration.

All languages, including disabled ones, are validated before the artifact is
created. Only `dist` is published: config/app.json, manifest.json, story JSON and
referenced images for active languages. language.json, README, tests, workflows,
.git and source scripts are excluded from dist. The manifest is regenerated
completely; there are no manually maintained date lists.

Upload and the separate deploy job are allowed only outside pull requests on
refs/heads/main. Deployment depends on a successful build; there is no always(),
continue-on-error, partial upload or site cleanup before building. Only deploy
receives pages:write and id-token:write. The standard configure-pages,
upload-pages-artifact and deploy-pages actions are used. Concurrency does not
cancel an active publication when a new push arrives. One complete artifact is deployed.

If validation, tests or building fail, deployment is not invoked and the current
publication is not changed. Before the first successful publication, there is no
previous version. Preservation of the previous site after such a failure must be
confirmed on GitHub using the acceptance steps below; a local test does not prove
GitHub Pages behaviour.

Failure of an HTTP check after a version has been deployed differs from failure
of a preliminary check: the CDN may still serve an old snapshot. The workflow
does not add automatic rollback or guarantee instant consistency across CDN nodes.

## Connecting to GitHub after choosing the repository

1. Create or select the Content Repository and configure its remote. The local
   repository already exists on main; do not run git init again.
2. Before every commit, read `.agents/skills/pre-commit-secret-check/SKILL.md` and
   run `bash scripts/check-staged-secrets.sh` from the repository root. A failed
   check prohibits committing. Preserve existing hook configuration. No commit
   or push was performed during local preparation.
3. In Settings → Pages, select Source: GitHub Actions and allow Actions in the
   repository settings. If necessary, configure the github-pages environment
   rules to permit deployment from main. For another primary branch, update all
   main references in the workflow.
4. Push the verified sources to the selected repository. Check that build and
   deploy succeed, and record the URL from the github-pages environment or the
   deployment step.
5. Check the exact manifest.json and config/app.json resource URLs. The content
   site's root page is not the application; the client does not require index.html here.
6. Later, set frontend VITE_CONTENT_BASE_URL to the Pages base URL, including the
   repository path when present. For local use, restart Vite after changing the
   environment. Subsequent content updates do not require rebuilding the frontend.

Repository names/addresses and the public URL are not hardcoded into the generator
or client. Public content must not contain secrets. CI does not visit external
historical source links: it checks URL structure, not site availability or accuracy.

## HTTP and CDN verification

From the Content Repository root, against your local server:

~~~powershell
node scripts/verify-publication.mjs http://127.0.0.1:8080 --origin http://127.0.0.1:5174
~~~

Use the actual frontend origin, matching the server's FRONTEND_ORIGIN. The script
checks all dist files: HTTP 200, MIME, CORS and SHA-256 of every response. JSON and
images are compared byte for byte with the specific artifact. Requests use
cache: no-store, with a 10-second timeout per request. Any error produces a nonzero
exit code. Errors are not hidden by automatic retries.

For Pages, first download and unpack the github-pages artifact from the exact run
being checked (the artifact.tar archive). Then use --dist to specify the directory
containing its manifest.json:

~~~powershell
node scripts/verify-publication.mjs https://OWNER.github.io/REPOSITORY/ --dist C:/Temp/pages-artifact --origin https://FRONTEND-ORIGIN
~~~

OWNER/REPOSITORY and FRONTEND-ORIGIN are placeholders, not selected addresses.
A new local build creates a different generatedAt and cannot replace the artifact
of the run being checked. Do not rebuild the reference snapshot between checks
of the same publication.

The report prints SHA-256, request durations, and observed Cache-Control, Age and
CORS headers. These durations do not measure total deployment propagation delay.
If origin is omitted, only public CORS `*` is accepted. The script does not configure
server headers or require Pages responses to contain Cache-Control: no-store:
GitHub Pages sets its own CDN headers. `_headers` files and local server headers
are not carried over to Pages. Client no-store does not guarantee immediate
availability of a new version.

If an old response is returned, repeat the check later using the same reference
snapshot and record the first matching time, URL, run and observed headers. Do not
replace the main URL with a cache-busting query: check the path the client actually uses.

## Target-host acceptance procedure

These checks were completed in iteration 13; see [PAGES_ACCEPTANCE.md](PAGES_ACCEPTANCE.md).
Use the following procedure when repeating acceptance for future changes.

- Successful deployment: all public files are available over HTTPS, MIME/CORS are
  correct, and verification matches the artifact. Source scripts and internal
  files are not published.
- Story additions/deletions, language renaming/disabling and a new language are
  reflected after publication without frontend changes. Check that deleted
  resources are absent.
- After a correct publication, corrupt a test story in a disabled language during
  a separate controlled check: build must fail and deploy must be skipped; the
  previous public bytes and generatedAt must remain. Then fix the source.
- When replacing an image, use a new filename in image. Check new bytes at the new
  URL and record CDN delay for JSON and the image. Do not reuse the old filename.
- Record the run URL, Pages URL, time, origin and results in the acceptance report.
  Do not mark cloud criteria complete based solely on a local run.

To recover from an unwanted change that was successfully published, restore the
correct sources and create a new verified deployment from main. Do not rerun an
old run as a way to bypass current validation.

## Workflow configuration sources

- [GitHub: custom workflows for Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [Checkout](https://github.com/actions/checkout), [setup-node](https://github.com/actions/setup-node)
- [Upload Pages artifact](https://github.com/actions/upload-pages-artifact), [deploy-pages](https://github.com/actions/deploy-pages)

Major tags were checked against the official READMEs. Execution of these Actions
is not emulated in local PowerShell and is not claimed to have been verified.

## Historical test-dataset check — 8 December 2026

This run preceded replacement of stories/ with real editions. The figures below
refer to the previous test snapshot and do not verify HTTP delivery of updated content.

npm run validate/build: six test stories and two languages passed.
npm test: 33 tests passed. HTTP verification of the running server on port 8080:
all 14 files matched dist, MIME and CORS for origin 5174 were correct; JSON used no-store.
An invalid B2 in a disabled language blocked the build and preserved SHA-256 of all
previous HTTP responses in an isolated test. Catalog changes and a new image
filename/bytes were checked locally. These results are not Pages acceptance.

## Historical local state after replacing stories — 8 December 2026

`npm run validate` successfully rechecked the current six editions and configuration.
The generator and HTTP client were checked on matching Skill files in a temporary
snapshot: 30 adaptations and 90 questions, without changing the working dist.
Details and limitations are recorded in [CONTENT_COMPATIBILITY.md](CONTENT_COMPATIBILITY.md).

The historical build, 33-test and running-server HTTP results above are not
presented as a new run after story replacement. Tests for preserving the previous
snapshot on failure remain useful regression checks. Before the first publication,
run validate, test and build on the current checkout, and verify HTTP/CDN against
the exact artifact of the run being published.

The local checks above preceded public Pages acceptance. Target-host verification
has since completed; see PAGES_ACCEPTANCE.md for the deployment, rejection and
restoration evidence. Historical records do not describe the current deployment status.

## Content consistency review — 8 December 2026

Validation of all six current editions, all 33 tests and generation of the working
dist succeeded with Node.js 26.14.0. Regression tests exercised local HTTP delivery
using temporary datasets. This run does not establish public Pages/CDN acceptance.

## Controlled workflow acceptance modes

The workflow_dispatch acceptance_check input defaults to normal. Push and PR runs
also select normal, so they always use committed sources.

- normal publishes the ordinary generated snapshot.
- reject-disabled intentionally fails validation of a runner-only copy with B2
  missing from a disabled language; upload/deployment must not execute.
- catalog publishes a temporary derived catalog to test removal, renaming, disabling,
  a new empty language and a renamed image. Obtain explicit authorization for that
  public change, then run normal immediately and verify restoration.

The helper and its regression tests live in tests/pages-acceptance.mjs and
tests/pages-acceptance.test.mjs. They do not edit production stories/config. The
image check preserves WebP bytes and changes only its filename/reference.

All 36 tests passed locally and in GitHub Actions. The recorded cloud checks
confirmed max-age=600 response headers, CORS *, exact bytes and no-store requests.
They do not guarantee immediate global CDN consistency. See PAGES_ACCEPTANCE.md
and PAGES_ACCEPTANCE.json for the exact runs and restored snapshot.
