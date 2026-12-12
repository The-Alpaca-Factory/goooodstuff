#!/usr/bin/env bash
# Deletes the pr-<n> Worker Preview of goooodstuff-dev. A preview that is already gone counts as success.
set -uo pipefail

n="${1:-}"
if ! [[ "$n" =~ ^[0-9]+$ ]]; then
  echo "::error::Usage: delete-pr-preview.sh <pull request number>"
  exit 2
fi

if out=$(bunx wrangler preview delete --env dev --name "pr-$n" --skip-confirmation 2>&1); then
  echo "Deleted preview pr-$n."
  exit 0
fi

# Cloudflare API error 10025: the Preview does not exist.
if grep -qiE '10025|not found' <<< "$out"; then
  echo "Preview pr-$n does not exist."
  exit 0
fi

echo "$out"
echo "::error::Could not delete preview pr-$n."
exit 1
