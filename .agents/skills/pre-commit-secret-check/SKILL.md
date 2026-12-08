---
name: pre-commit-secret-check
description: Check staged Git content for secrets before every commit and block commits containing sensitive credentials.
---

# Pre-commit Secret Check

Before every Git commit, run the repository script `scripts/check-staged-secrets.sh` from the target repository root using Bash in a Linux terminal (or Git Bash on Windows). A nonzero exit code blocks the commit. Do not retry with `--no-verify`, disable hooks, or remove findings to bypass the check.

The scanner reads complete staged versions of added, copied, renamed, and modified files, including content already present in those files. It detects private keys, common provider tokens, credential URLs, and sensitive literal assignments. Diagnostics include file, line, and credential type; never print the credential value or source line. A scan failure also blocks the commit.

When a finding occurs, explain its location and type, remove the credential from the staged content, use environment variables or a secret store, and rerun the check. Recommend rotation for real exposed credentials. Do not automatically edit or unstage unrelated user changes. A successful scan permits the normal commit workflow; other hooks may still reject it.

For automatic enforcement outside Codex, install a repository pre-commit hook that runs the scanner. Preserve existing hooks and hook configuration. In de-geschiedenis-van-de-dag-fe the tracked hook is `.githooks/pre-commit`, configured with `git config --local core.hooksPath .githooks`. New clones need this configuration too.

This is a heuristic local check, not proof that all sensitive data is absent. Git hooks can be bypassed explicitly; mandatory organization enforcement requires a server or CI check as well. Never claim that this hook scans commit messages or repository history.

