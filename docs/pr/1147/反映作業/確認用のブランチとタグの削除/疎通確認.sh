#!/bin/sh
set -eu

if git ls-remote --exit-code origin refs/heads/develop > /dev/null; then
  echo "リモートの参照: ok"
else
  echo "リモートの参照: failed"
  exit 1
fi
if gh api repos/shuhei1101/mdmark --silent; then
  echo "GitHub の API: ok"
else
  echo "GitHub の API: failed"
  exit 1
fi
