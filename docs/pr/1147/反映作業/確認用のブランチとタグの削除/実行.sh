#!/bin/sh
# 「workflow のランナーでの起動」が作成したブランチ・タグ・ラベルを削除し、確認用のラベルの Issue を閉じる
set -eu

REPO=shuhei1101/mdmark

fail() {
  echo "$1: failed"
  echo "$2" >&2
  exit 1
}

# 前提確認
if [ $# -gt 1 ] || { [ $# -eq 1 ] && [ "$1" != "--dry-run" ]; }; then
  fail "前提確認" "引数は無しか --dry-run のみです"
fi
DRY_RUN=${1:-}
git ls-remote --exit-code origin refs/heads/develop > /dev/null || fail "前提確認" "リモートを参照できません"
echo "前提確認: ok"

# 計画（--dry-run もここを通る）
delete_ref() {
  if [ -z "$(git ls-remote origin "refs/$1")" ]; then
    echo "$1 の削除: skipped"
    return 0
  fi
  if [ "$DRY_RUN" != "--dry-run" ]; then
    gh api -X DELETE "repos/$REPO/git/refs/$1" --silent || fail "$1 の削除" "削除できません"
  fi
  echo "$1 の削除: changed"
}

delete_ref heads/e2e-dist-1147
delete_ref tags/e2e-npm-1147
labels=$(gh label list -R "$REPO" --search e2e-pr1147 --json name --jq '.[].name') || fail "ラベル e2e-pr1147 の削除" "ラベルを参照できません"
if printf '%s\n' "$labels" | grep -qx e2e-pr1147; then
  for number in $(gh issue list -R "$REPO" --state open --label e2e-pr1147 --json number --jq '.[].number'); do
    if [ "$DRY_RUN" != "--dry-run" ]; then
      gh issue close "$number" -R "$REPO" || fail "Issue #$number のクローズ" "閉じることができません"
    fi
    echo "Issue #$number のクローズ: changed"
  done
  if [ "$DRY_RUN" != "--dry-run" ]; then
    gh label delete e2e-pr1147 -R "$REPO" --yes || fail "ラベル e2e-pr1147 の削除" "削除できません"
  fi
  echo "ラベル e2e-pr1147 の削除: changed"
else
  echo "ラベル e2e-pr1147 の削除: skipped"
fi
