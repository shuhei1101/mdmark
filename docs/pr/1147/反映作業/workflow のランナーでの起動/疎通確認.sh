#!/bin/sh
set -eu

REPO=shuhei1101/mdmark

for name in gh git jq; do
  if command -v "$name" > /dev/null 2>&1; then
    echo "$name コマンド: ok"
  else
    echo "$name コマンド: failed"
    exit 1
  fi
done
for workflow in test.yml develop-dist.yml npm-publish.yml; do
  if ! state=$(gh api "repos/$REPO/actions/workflows/$workflow" --jq .state 2>&1) || [ "$state" != "active" ]; then
    echo "$workflow の参照: failed"
    echo "$state" >&2
    exit 1
  fi
  echo "$workflow の参照: ok"
done
