#!/bin/sh
set -eu

VERSION=$(node -p 'require("./vscode/package.json").version')
INSTALLED=$(code --list-extensions --show-versions | grep -i '^ShuheiNishikawa\.mdmark-vscode@' || true)
echo "入っている拡張機能: ${INSTALLED:-なし}"
if [ "$INSTALLED" = "ShuheiNishikawa.mdmark-vscode@$VERSION" ]; then
  echo "拡張機能のバージョン: ok"
else
  echo "拡張機能のバージョン: failed"
  exit 1
fi
