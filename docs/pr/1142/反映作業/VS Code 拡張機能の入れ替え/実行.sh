#!/bin/sh
set -eu

# 前提確認
if [ $# -gt 1 ] || { [ $# -eq 1 ] && [ "$1" != "--dry-run" ]; }; then
  echo "前提確認: failed"
  exit 1
fi
if [ ! -f vscode/package.json ]; then
  echo "前提確認: failed"
  echo "vscode/package.json がありません" >&2
  exit 1
fi
VERSION=$(node -p 'require("./vscode/package.json").version')
VSIX="$(pwd)/vscode/mdmark-$VERSION.vsix"
echo "前提確認: ok"

# 計画（--dry-run もここを通る）
echo "作る .vsix: $VSIX"
if [ "${1:-}" = "--dry-run" ]; then
  echo ".vsix の作成: changed"
  echo "入れ替えのコマンド: code --install-extension \"$VSIX\""
  exit 0
fi

# 適用
LOG=$(mktemp)
trap 'rm -f "$LOG"' EXIT
# 拡張機能のビルドはリポジトリの直下の src/ を読み込むため、直下の依存も入れる
for step in "npm ci" "npm --prefix vscode ci" "npm --prefix vscode run package"; do
  if ! $step > "$LOG" 2>&1; then
    echo ".vsix の作成: failed"
    echo "$step"
    tail -20 "$LOG" >&2
    exit 1
  fi
done
if [ ! -f "$VSIX" ]; then
  echo ".vsix の作成: failed"
  echo "$VSIX がありません" >&2
  exit 1
fi
echo ".vsix の作成: changed"
echo "入れ替えのコマンド: code --install-extension \"$VSIX\""
