# GitHub Pages acceptance — iteration 13

Completed on 8 December 2026. This is target-host evidence, not a local simulation.

- Repository: [voylenkong/de-geschiedenis-van-de-dag-content](https://github.com/voylenkong/de-geschiedenis-van-de-dag-content).
- Base URL: https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/
- [Published manifest](https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/manifest.json).
- [Published configuration](https://voylenkong.github.io/de-geschiedenis-van-de-dag-content/config/app.json).
- Source revision for the controlled checks: `85e1539a08ee578c2bd028f22070ac5e7476597e`.

The user explicitly approved making the repository public after GitHub rejected
Pages for the previous private repository on the current plan. Pages uses the
workflow build source and HTTPS. The user also explicitly approved the temporary
catalog snapshot and its restoration.

## Executed runs

| Check | Actions run | Result |
| --- | --- | --- |
| Initial publication after Pages enablement | [48148983430, attempt 2](https://github.com/voylenkong/de-geschiedenis-van-de-dag-content/actions/runs/48148983430) | Success |
| Normal publication with acceptance tooling | [48151899971](https://github.com/voylenkong/de-geschiedenis-van-de-dag-content/actions/runs/48151899971) | Success; 14 files matched its artifact |
| Invalid disabled-language copy | [48152195958](https://github.com/voylenkong/de-geschiedenis-van-de-dag-content/actions/runs/48152195958) | Expected build failure; deployment skipped |
| Temporary catalog changes | [48152720285](https://github.com/voylenkong/de-geschiedenis-van-de-dag-content/actions/runs/48152720285) | Success; 10 files matched its artifact |
| Restore committed content | [48153051249](https://github.com/voylenkong/de-geschiedenis-van-de-dag-content/actions/runs/48153051249) | Success; 14 files matched its artifact |

The deliberately failed run is a completed rejection test, not an unresolved
deployment defect. Successful runs validated six input editions and passed all
36 tests using Node.js 24.15.0. Local validation and 36 tests also passed with
Node.js 26.14.0 and npm 11.21.3.

## Publication and client checks

For each positive snapshot, the exact github-pages artifact was downloaded. Its ZIP
SHA-256 matched GitHub's artifact digest. All public JSON/images then matched the
unpacked artifact byte for byte over ordinary HTTPS URLs using cache: no-store.
MIME was correct, CORS allowed the local consuming origin through `*`, and source
scripts, tests, language.json, README and .git/config returned 404.

The actual frontend content service loaded the public configuration, manifest and
stories, using no-store for all JSON. It accepted the new language and changed
catalog without a frontend code change or rebuild. This was an HTTP/service check;
the frontend was not deployed and physical Telegram was not tested.

## Rejection preserves the published snapshot

The manual reject-disabled mode copied input into runner temporary storage,
disabled English in that copy, and removed B2 from its story. Real repository
stories and administrative configuration were not edited.

GitHub logged `stories/en/2026-12-08/story.json.levels.B2: required`. Build failed
before artifact upload and deploy was skipped. Afterwards all 14 published files
still matched the preceding successful artifact, including unchanged generatedAt
`2026-12-08T20:17:04.796Z`.

## Catalog changes and restoration

The explicitly authorized catalog mode altered a temporary copy only:

- Disabled en: its story and image returned 404.
- Removed nl/2026-12-04 from the snapshot: both resources returned 404.
- Renamed nl to Nederlands (controle): the manifest and client reflected the name.
- Added empty fr/Français: discovered through the manifest without frontend changes.
- Renamed the nl/2026-12-05 image to pages-check-image.webp and changed image in its
  JSON: the new URL returned 200 and the previous URL returned 404.

The WebP bytes were deliberately preserved; this checked filename-based asset
replacement, not a new illustration or visual revision. No fictional learning
story or replacement artwork was published.

Normal mode then republished the original six editions: en on 8 December and nl
on 4–8 December. Both language names and all original resources were restored;
fr disappeared and the temporary image URL returned 404. Verification finished at
20:24:12 UTC; the restored artifact had generatedAt `2026-12-08T20:22:59.561Z`.
Git confirmed no source changes under stories/ or config/ relative to the original
publication revision.

## Observed CDN behaviour

Pages returned `Cache-Control: max-age=600` for JSON and images, `Age: 0` at the
recorded checks, and `Access-Control-Allow-Origin: *`. Client no-store was verified;
the response header is not no-store and no custom Pages cache-header control is claimed.

All ordinary URLs matched the catalog snapshot by 20:22:40 UTC, within about
68 seconds of its workflow completing at 20:21:33. Restored resources matched by
20:24:12 UTC, within about 54 seconds of workflow completion at 20:23:19. These are
observation upper bounds at the tested edge, including the delay before checks;
they do not measure minimum propagation time or guarantee consistency at every edge.

No cache-busting query was used. Exact hashes, observed headers, resource statuses
and artifact identifiers are recorded in [PAGES_ACCEPTANCE.json](PAGES_ACCEPTANCE.json).
The records describe those runs; later documentation-only deployments create a new
generatedAt and must be checked against their own artifacts.

## Repeating controlled checks

Use the workflow_dispatch acceptance_check input:

- normal: publish committed sources; this is also the default for push/PR builds.
- reject-disabled: intentionally fail validation of a runner-only copy; publish nothing.
- catalog: temporarily publish the derived catalog described above. Obtain explicit
  authorization for this public change, then always run normal and verify restoration.

The helper lives in tests/pages-acceptance.mjs. Fixtures and transformations do not
change source editions, the Skill contract or the application contract.

## Acceptance status

- [x] Independent publication of config, manifest, stories and images.
- [x] Catalog removal/addition, renaming/disabling and new-language discovery verified after deployment.
- [x] Invalid disabled-language input blocks deployment; previous published bytes remain available.
- [x] HTTPS, MIME, CORS, no-store requests, observed CDN behaviour and a new image filename checked.
- [x] Original catalog restored; source stories/config preserved.

Content portions of T-02/T-03 and iteration 13 are complete for these recorded
checks. Application publication belongs to iteration 14; Telegram checks remain T-04.
