#!/bin/sh
set -eu

if [ -f vscode/package.json ]; then
  echo "拡張機能の package.json: ok"
else
  echo "拡張機能の package.json: failed"
  exit 1
fi
if command -v npm > /dev/null 2>&1; then
  echo "npm: ok"
else
  echo "npm: failed"
  exit 1
fi
if command -v code > /dev/null 2>&1; then
  echo "code コマンド: ok"
else
  echo "code コマンド: failed"
  exit 1
fi
