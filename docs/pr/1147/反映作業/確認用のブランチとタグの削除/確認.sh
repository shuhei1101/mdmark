#!/bin/sh
set -eu

rc=0
if refs=$(git ls-remote origin refs/heads/e2e-dist-1147 refs/tags/e2e-npm-1147) && [ -z "$refs" ]; then
  echo "確認用のブランチとタグ: ok"
else
  echo "確認用のブランチとタグ: failed"
  echo "${refs:-リモートを参照できません}"
  rc=1
fi
if labels=$(gh label list -R shuhei1101/mdmark --search e2e-pr1147 --json name --jq '.[].name') && ! printf '%s\n' "$labels" | grep -qx e2e-pr1147; then
  echo "確認用のラベル: ok"
else
  echo "確認用のラベル: failed"
  rc=1
fi
exit "$rc"
