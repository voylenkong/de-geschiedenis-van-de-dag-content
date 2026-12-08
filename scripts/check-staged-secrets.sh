#!/usr/bin/env bash
set -euo pipefail
trap 'printf "%s\n" "Commit blocked: secret scanning failed." >&2' ERR
cd "$(git rev-parse --show-toplevel)"
paths=$(mktemp)
trap 'rm -f "$paths"' EXIT
git diff --cached --name-only --diff-filter=ACMR -z > "$paths"
labels=('Private key' 'AWS access key' 'GitHub token' 'Service API token' 'Credential in URL' 'Sensitive assignment')
rules=(
  '-----BEGIN (RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----'
  '\b(AKIA|ASIA)[A-Z0-9]{16}\b'
  '\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b'
  '\b(sk-(proj-)?[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,})\b'
  '[a-zA-Z][a-zA-Z0-9+.-]*://[^[:space:]/:]+:[^[:space:]/@]+@'
  "[\"']?\\b[a-zA-Z0-9_]*(secret|password|passwd|api[_-]?key|access[_-]?token|auth[_-]?token|private[_-]?key)[a-zA-Z0-9_]*\\b[\"']?[[:space:]]*[:=][[:space:]]*[\"']?([^[:space:]\"',;}{]{8,})"
)
placeholder='^(\$|<|process\.env\.|import\.meta\.env\.|os\.environ|ENV\[|your[_-]|example|placeholder|changeme|REPLACE_|\*+$)'
found=0
while IFS= read -r -d '' path; do
  content=$(git show ":$path")
  number=0
  while IFS= read -r line || [[ -n "$line" ]]; do
    number=$((number + 1))
    for i in "${!rules[@]}"; do
      # Provider token rules are case sensitive; assignments and URLs are not.
      if (( i >= 4 )); then shopt -s nocasematch; else shopt -u nocasematch; fi
      if [[ "$line" =~ ${rules[$i]} ]]; then
        if (( i == 5 )) && [[ "${BASH_REMATCH[2]}" =~ $placeholder ]]; then continue; fi
        printf 'Secret check: %q:%d: %s (value redacted)\n' "$path" "$number" "${labels[$i]}" >&2
        found=1
      fi
    done
  done <<< "$content"
done < "$paths"
if (( found )); then
  printf '%s\n' 'Commit blocked. Remove sensitive values from the index. Rotate any exposed real credentials.' >&2
  exit 1
fi
printf '%s\n' 'Secret check passed.'
