# Skill and content compatibility — T-01

Updated on 8 December 2026 after the test dataset was replaced with current editions.
The files in this Content Repository were checked against the current SKILL.md and
openapi.yaml in the neighbouring Skill repository. Skill sources, content and
validators were not modified during the audit.

## Audited editions

| Language | Date | Edition | image.webp size, bytes | Dimensions, px |
| --- | --- | --- | ---: | --- |
| en | 2026-12-08 | A Christmas Prince with a Real Budget | 170010 | 721 × 680 |
| nl | 2026-12-04 | De gevangene die niet door de open deur kon | 192762 | 1200 × 900 |
| nl | 2026-12-05 | De keizer die zijn eigen bruiloft niet kende | 39494 | 431 × 410 |
| nl | 2026-12-06 | Een stoel uit de hemel | 194158 | 757 × 1000 |
| nl | 2026-12-07 | De dokter die konijnengeboorten liet drukken | 198808 | 750 × 615 |
| nl | 2026-12-08 | De bisschop en zijn duiveltjes | 53014 | 360 × 500 |

Total: 6 editions, 2 active languages, 30 adaptations across A0–B2, and 90 questions.
Each edition directory contains story.json and image.webp. These are current Skill
files, rather than the previous fictional fixtures. Synthetic test data remains
separate in tests/ and does not constitute publishable stories.

## Verified results

- The standard `npm run validate` command in the Content Repository successfully
  checked all six stories and the configuration using the existing publication validator.
- JSON and images for all six editions in this repository match the audited Skill
  files byte for byte; the match was checked using SHA-256.
- An audit of the actual generator in a temporary directory produced a complete
  manifest and publication snapshot. The actual frontend HTTP client loaded config,
  manifest, all stories and images from a temporary loopback server. The working
  dist directory was not rebuilt.
- All fields in the current JSON were preserved in client models, including
  description, sources, imageCredit, texts and quizzes. Images were preserved byte for byte.
- Checks covered version 1, language/date agreement with paths, required fields,
  all five levels, three questions per level, four nonempty options, and indices
  0–3. All 90 questions also have unique options, as required by the Skill.
- All six editions have imageCredit with text and a URL. Checks covered file
  existence, the RIFF/WEBP container, chunk boundaries and image dimensions.

The audit used the existing frontend `scripts/audit-skill.mjs`. It runs the actual
validators, generator and HTTP client, then removes its temporary files. No new
dependencies were installed. This check does not replace visual acceptance of
Reader/Quiz for the updated corpus or claim that such acceptance was repeated.

## Contracts: alignment and remaining differences

The current Skill OpenAPI requires lowercase ISO 639-1 codes through the shared
LanguageCode schema. The previous statement about BCP 47 and acceptance of en-GB is
obsolete: regional tags are now unsupported by both the Skill schema and the application.

| Area | Application requirements and validators | Current Skill OpenAPI |
| --- | --- | --- |
| Language code | Assigned two-letter ISO 639-1 code | Same, using the shared LanguageCode enum |
| image | Safe local filename from JSON, with a supported extension | image.webp only |
| imageCredit | Optional; text required when present, url optional | Optional; both text and url required when present |
| Additional fields | Compatible optional extensions are ignored | additionalProperties: false on objects |
| Quiz options | Four nonempty strings and an integer correctIndex from 0 to 3 | Also requires uniqueItems: true |
| URL | HTTP/HTTPS, without embedded credentials | format uri and pattern ^https?://; no separate prohibition of credentials |

All current editions fall within the compatible intersection. This does not imply
full contract equivalence or guarantee compatibility of arbitrary future JSON.
The differences were not resolved by silently changing requirements, the Skill or
validators. Abbreviated examples with empty quiz arrays are not valid publishable content.

OpenAPI constraints were established by reading the source, rather than automated
validation against a YAML/OpenAPI metaschema. The programmatic checks above used
the existing application validators and the audit's separate checks.

SHA-256 of the audited openapi.yaml:
`1dee60d4088363787a1f4f63c8044a820e56b2abe22194ef8859f6243b777b6a`.
Repeat the audit after changes to the schema or stories.

## Reproducing the checks

In the Content Repository:

~~~sh
npm run validate
~~~

From the frontend root, with both neighbouring repositories available and
frontend dependencies installed:

~~~sh
node scripts/audit-skill.mjs ../de-geschiedenis-van-de-dag-skill ../de-geschiedenis-van-de-dag-content
~~~

This audit reads stories from the Skill and configuration from the Content Repository.
To verify transferred files, also compare SHA-256 hashes of story.json and image.webp
between repositories: successfully checking the Skill sources alone does not prove
that their copies in the Content Repository match. This comparison was performed
for all six editions in the current audit.

## Status and limitations

T-01 is complete for structural compatibility of the current six editions,
manifest generation and client loading. Historical accuracy, CEFR quality, semantic
uniqueness of correct answers, text/image reuse rights and availability of external
sources were not re-established in this audit. Attribution was preserved from the
source files; this is not a new confirmation of licences.

This structural audit did not itself verify deployment. Subsequent public Pages
acceptance completed on 8 December 2026: see [PAGES_ACCEPTANCE.md](PAGES_ACCEPTANCE.md).
Publication instructions remain in [PUBLISHING.md](PUBLISHING.md).
This audit replaces the old report covering four Dutch samples from 4–7 December.
