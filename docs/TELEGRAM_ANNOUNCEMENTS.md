# Telegram announcements after publication

This optional publishing feature posts at most one message per day, listing that
date's newly published active-language stories after a successful normal main push
deployment. Previous dates are never included. It does not implement the
Telegram Mini App or alter story/config/manifest schemas. It uses standard Node.js
APIs and GitHub's built-in workflow token; no external database or npm package is needed.

## Configure and activate

1. Create a Telegram bot through @BotFather. Add it to the destination channel as
   an administrator with permission to post messages.
2. In repository Settings → Secrets and variables → Actions, configure:

   | Kind | Name | Value |
   | --- | --- | --- |
   | Secret | TELEGRAM_BOT_TOKEN | BotFather's token |
   | Secret | TELEGRAM_CHAT_ID | Channel numeric ID, or public @username |
   | Variable | TELEGRAM_APP_URL | Public HTTPS Mini App/app entry URL for the Read stories button |
   | Variable | TELEGRAM_TIME_ZONE | IANA publication time zone, for example Europe/Amsterdam |
   | Variable | TELEGRAM_ANNOUNCEMENTS_ENABLED | true to enable; unset/false disables the job |

   Configure the secrets/link/time zone first; enable last. Never paste the token
   into source, logs, story JSON, public configuration or a manual curl command.
   A numeric channel ID is preferable because it survives username changes. Keep
   the same ID representation: markers are scoped to the exact chat ID string.
3. Ensure repository Actions policy permits contents:write for the announce job
   and creation of tags under telegram-announcements/. The job receives GITHUB_TOKEN
   automatically; do not create a personal access token or weaken main protection.
4. Merge the feature through a PR to main and let the normal push workflow finish.
   If enabling after the feature is merged, merge a documentation-only activation
   change. The first enabled successful normal push records the whole current active
   archive as its baseline and sends no messages. Do this before adding stories you
   want announced. Rerunning that first activation commit also sends nothing.
5. On the next content-changing normal push, verify the announce job and the channel.
   Today's eligible editions should produce one combined title/date/language message with
   a Read stories button. This is the live acceptance step; mocked tests are not
   proof of bot permissions, successful sending or GitHub token permissions.

Enabling the variable alone does not run a workflow. All workflow_dispatch runs
are excluded, including normal restoration after acceptance. No manual acceptance
deployment or PR receives bot secrets in a sending job. Invalid/missing settings
fail the enabled job before sending; they do not fall back to another channel/link.

## Edit the post text and button

Edit [config/telegram.json](../config/telegram.json) through your normal PR workflow:

```json
{
  "schemaVersion": 2,
  "messageTemplate": "Today’s stories · {date}\nNew stories are ready to read. ({languages})",
  "buttonLabel": "Read stories"
}
```

Version 2 contains only schemaVersion, nonempty messageTemplate and nonempty
buttonLabel. Use `\n` for line breaks. messageTemplate supports `{date}` (YYYY-MM-DD)
and required `{languages}`.
`{languages}` automatically lists the included editions' unique uppercase ISO codes,
sorted alphabetically, for example EN, NL. No country flags or story titles appear
in the default message, so more languages do not create long lists of titles.
Braces are reserved for these exact placeholders; unknown/unclosed placeholders
fail validation. Obsolete per-story fields and detailed-list placeholders are rejected
in version 2. No expressions or executable code
are supported. The label is literal text, without placeholder substitution.

Default example (the button remains a separate inline button):

```text
Today’s stories · 2026-12-11
New stories are ready to read. (EN, NL)
```

Existing version 1 files remain supported: their original per-edition messageTemplate
is rendered once per current-date story and joined inside a single Telegram message.
Use version 2 for compact notifications without story titles or language-name rows.
Only this publishing-only configuration gains version 2; public content schemas do not change.

All output remains plain text: HTML and Markdown are not interpreted. Version 2
uses only the date and validated language codes, substituted once. Legacy version 1
normalizes and limits title/language text to 250 characters per value.
The template and rendered message must fit the 4096-character
limit. Every candidate message is rendered and validated before any send claim.
buttonLabel changes the inline button text; its destination still comes from the
TELEGRAM_APP_URL repository variable.

Run npm run validate after editing. Missing/malformed/unsupported configuration or
invalid placeholders block validation/build, including when announcements are
disabled. The file is publishing-only configuration: it is not copied into dist
or served to frontend clients, and it must never contain secrets. It does not
change config/app.json or the public data schemas. A configuration-only commit
updates future post wording without sending a post or resending earlier editions.

## What counts as new

The announcement identity is channel/date, independent of title, level, image or
commit. The baseline is the active-language catalog at first activation. Afterwards,
only editions dated today in the configured time zone and outside that baseline
are considered. Older unannounced editions are not caught up; disabled languages
and future editions are excluded. There is no midnight scheduler: future content
requires a content-changing normal push on its own date. Baseline editions are never backfilled.

The deployed push must have changed something under stories/. Documentation-only,
config-only and workflow-only changes never post, even when an older eligible story
has not yet been claimed. The first eligible publication reserves that day's message.
Subsequent edits, language reenabling, additions later that day and reruns do not
create another message or edit the first one. Publish the day's intended language
editions together to include them in the same post.

Before sending anything, ordinary Pages URLs must return the exact run's manifest
generatedAt/catalog and candidate story JSON/image bytes from the checked-out
revision. The script retries these read-only checks up to twelve times with ten
seconds between attempts. Stale/invalid content fails before claiming stories.
There is no cache-busting URL, Telegram retry or rollback of a successful deployment.
The app button uses the configured entry URL; no unsupported per-story deep-link
parameters are invented. Titles/language names are plain text and limited in length.

## Persistent duplicate prevention

The script creates lightweight Git tags through GitHub's Git References API:

```text
refs/tags/telegram-announcements/<SHA-256 of exact chat ID>/baseline
refs/tags/telegram-announcements/<SHA-256 of exact chat ID>/days/<date>
```

The baseline points to the initial deployed revision. Its active catalog is read
from Git history; there is no hand-maintained archive list. Each daily tag points
to the revision that reserved its one combined send. Old stories/<language>/<date>
tags remain unchanged: an old claim for today's date suppresses automatic regrouping
for that day, even if the old attempt was unconfirmed. This avoids duplicate posts
during migration. Older claims never cause yesterday's stories to appear today.
The full-history checkout includes these
revisions. Baseline/claim state is repository metadata, excluded from Pages assets.
Tags contain no bot token or raw channel ID; the hashed ID is a namespace, not secret
storage or anonymization. Do not delete, retarget or auto-clean these tags. Keep them
when migrating the repository. Never use expiring workflow caches as the authority.

Creating a reference is atomic: one runner wins, a conflicting runner reads the
existing claim and skips. The normal workflow also serializes main runs. If a marker
cannot be read/created, sending stops. Markers are written before sendMessage, so
reruns and a crash after a successful send do not repeat it. A single combined
message is sent for that date; any rejected or timed-out Telegram request stops
the job, retains the claim and is never automatically retried.

This is **at-most-once dispatch**, not guaranteed delivery. Telegram sendMessage
does not provide this workflow a transactional idempotency key with GitHub. A crash
between reservation and sending, or a timeout after Telegram may have accepted the
message, can leave an unconfirmed/missing post. A successful response logs the date
and message_id; the summary lists included edition identities. The marker itself
means reserved, not delivered.

## Failure and manual recovery

For diagnosis without sending, use Actions → Check Telegram configuration → Run
workflow on main with send_test left false after the diagnostic workflow has been merged. It calls getMe,
getChat and getChatMember to verify the configured bot, that the destination is a
channel, and administrator Post Messages permission. It never calls sendMessage,
creates tracking tags or deploys content. It uses repository secrets inside Actions;
do not copy tokens into chat or command arguments. The equivalent command where
the two Telegram secrets are already securely supplied as environment variables is
`node scripts/telegram-announcements.mjs --check`.

For an explicitly authorized delivery test, set send_test=true on a new manual
dispatch. This runs the same permission checks, then sends one configured-template
message prefixed [TEST — no story published], with a diagnostic title and the real
app button. It does not publish fictional story files or create/change story tags.
It prints the confirmed messageId or safe API error and never automatically retries.
Rerunning that workflow is blocked from sending again; another new dispatch would
send another post and requires fresh explicit authorization. Normal checks remain
read-only, and automatic story announcements never select this test mode.

Normal announcement runs also perform this preflight for eligible new stories
before reserving a send marker. Failures identify the API method and safe HTTP/API
error codes, with recognized reasons such as Unauthorized, Chat not found or Access
denied. They do not print raw Telegram descriptions, request URLs, tokens or chat IDs.
Unknown errors and invalid JSON responses retain only safe diagnostic details.
Read-only preflight calls (getMe, getChat and getChatMember) retry transport failures,
timeouts and HTTP 5xx responses at most twice, waiting one then two seconds. Each
request retains its ten-second timeout. Authentication, configuration and permission
errors are not retried. Exhausted preflight failures stop before a send claim, so
the original normal push job can be rerun safely after the connection recovers.
Post-reservation send errors still retain the marker and are not automatically
retried, even when Telegram explicitly rejects the request. These read-only retries
never apply to sendMessage.

- Pages verification failure: no edition claims are made. Wait for propagation,
  then rerun the original normal push workflow; its event retains the source diff.
- Marker permission/network failure: repair access; rerun. If GitHub accepted a
  claim before the response was lost, that edition stays suppressed. Inspect tags
  and the channel before considering recovery.
- Unconfirmed Telegram delivery: inspect the channel and the original run logs.
  A normal rerun skips the reserved edition. If the post exists, leave the claim.
  If you establish that it was not delivered, an operator may post it manually and
  leave the claim. Never delete a marker simply to make the workflow retry.
- Multiple stories: there is one combined send and one daily claim. A failed or
  uncertain send retains the whole day's claim; a rerun does not post part of the list.
- Renaming a channel, changing chat ID representation or moving to a new channel:
  disable announcements and migrate its marker namespace deliberately. A new exact
  chat ID establishes a new baseline instead of broadcasting the archive. Do not
  alternate IDs for the same channel, which would split its duplicate-prevention state.
- Disabling: unset TELEGRAM_ANNOUNCEMENTS_ENABLED or set it to false. Keep markers.
  Reenabling with the same channel retains the baseline and reserved editions.

Do not require the announce check as a prerequisite for merging: PRs skip it by
design. Keep the existing required build check. GitHub Actions contents:write is
broader than tag creation; restrict workflow changes through protected main and
only expose the bot token to the post-deploy job.

## Verification

Run npm test. Tests use temporary synthetic Git histories and mocked HTTP responses
only: archive baseline, reruns, concurrent claims, docs/config-only changes, skipped
events, disabled/future editions, CDN failures, secret redaction, failed claims and
uncertain Telegram responses. They do not create real tags or post to any channel.
Diagnostic tests also cover invalid tokens, inaccessible chats, missing posting
permissions and transport errors containing secrets. Passing the preflight proves
the bot's current access; it does not prove a future sendMessage will succeed.
No live Telegram acceptance has been performed as part of implementation.

References:

- [Telegram sendMessage](https://core.telegram.org/bots/api#sendmessage)
- [GitHub Git References API](https://docs.github.com/en/rest/git/refs#create-a-reference)
- [Passing workflow job outputs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/pass-job-outputs)
