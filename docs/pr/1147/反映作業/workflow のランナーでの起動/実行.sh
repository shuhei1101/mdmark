#!/bin/sh
# workflow 3 件を 4 回起動し、run の ID を tmp/pr1147/ に記録する。
# 記録した run が失敗していなければ、再実行しても起動しない
set -eu

REPO=shuhei1101/mdmark
WORK_BRANCH=chore/timeouts/measure-wait-limits
TEST_BRANCH=e2e-dist-1147
TEST_TAG=e2e-npm-1147
SOURCE_TAG=v0.17.1
LABEL=e2e-pr1147
NOT_BEFORE=20270101
STATE_DIR=tmp/pr1147

fail() {
  echo "$1: failed"
  echo "$2" >&2
  exit 1
}

remote_sha() {
  git ls-remote origin "$1" | cut -f1
}

# 前提確認
if [ $# -gt 1 ] || { [ $# -eq 1 ] && [ "$1" != "--dry-run" ]; }; then
  fail "前提確認" "引数は無しか --dry-run のみです"
fi
DRY_RUN=${1:-}
work_sha=$(remote_sha "refs/heads/$WORK_BRANCH")
[ -n "$work_sha" ] || fail "前提確認" "作業ブランチ $WORK_BRANCH がリモートにありません"
source_sha=$(remote_sha "refs/tags/$SOURCE_TAG^{}")
[ -n "$source_sha" ] || source_sha=$(remote_sha "refs/tags/$SOURCE_TAG")
[ -n "$source_sha" ] || fail "前提確認" "タグ $SOURCE_TAG がリモートにありません"
if [ "$DRY_RUN" != "--dry-run" ] && [ "$(date -u +%Y%m%d)" -lt "$NOT_BEFORE" ]; then
  fail "前提確認" "GitHub Actions の利用制限のため、2027-01-01 より前は起動しません"
fi
echo "前提確認: ok"

# 計画（--dry-run もここを通る）
# 記録した run が使用できる場合は 0 を返却する
has_run() {
  [ -s "$STATE_DIR/$1" ] || return 1
  conclusion=$(gh run view "$(cat "$STATE_DIR/$1")" -R "$REPO" --json conclusion --jq .conclusion) || fail "$1 の run の参照" "run を参照できません"
  [ -z "$conclusion" ] || [ "$conclusion" = "success" ]
}

dispatch() {
  key=$1
  shift
  if has_run "$key"; then
    echo "$key の起動: skipped"
    return 0
  fi
  echo "gh workflow run $*"
  if [ "$DRY_RUN" != "--dry-run" ]; then
    url=$(gh workflow run "$@" -R "$REPO" | grep -o 'https://[^ ]*/actions/runs/[0-9]*') || fail "$key の起動" "run の URL を取得できません"
    mkdir -p "$STATE_DIR"
    echo "${url##*/}" > "$STATE_DIR/$key"
    echo "$url"
  fi
  echo "$key の起動: changed"
}

create_ref() {
  ref=$1
  sha=$2
  if [ -n "$(remote_sha "$ref")" ]; then
    echo "$ref の作成: skipped"
    return 0
  fi
  echo "$ref -> $sha"
  if [ "$DRY_RUN" != "--dry-run" ]; then
    gh api "repos/$REPO/git/refs" -f ref="$ref" -f sha="$sha" --silent || fail "$ref の作成" "作成できません"
  fi
  echo "$ref の作成: changed"
}

labels=$(gh label list -R "$REPO" --search "$LABEL" --json name --jq '.[].name') || fail "ラベル $LABEL の作成" "ラベルを参照できません"
if printf '%s\n' "$labels" | grep -qx "$LABEL"; then
  echo "ラベル $LABEL の作成: skipped"
else
  if [ "$DRY_RUN" != "--dry-run" ]; then
    gh label create "$LABEL" -R "$REPO" --description "PR #1147 の workflow の確認用" || fail "ラベル $LABEL の作成" "作成できません"
  fi
  echo "ラベル $LABEL の作成: changed"
fi
create_ref "refs/heads/$TEST_BRANCH" "$work_sha"
create_ref "refs/tags/$TEST_TAG" "$source_sha"
dispatch test-unit test.yml --ref "$WORK_BRANCH" -f layer=unit
dispatch test-integration test.yml --ref "$WORK_BRANCH" -f layer=integration -f paths="tests/integration vscode/tests/integration"
dispatch develop-dist develop-dist.yml --ref develop -f ref="$TEST_BRANCH" -f test_registry=accept -f failure_label="$LABEL"
dispatch npm-publish npm-publish.yml --ref develop -f tag="$TEST_TAG" -f version="${SOURCE_TAG#v}" -f test_registry=accept -f failure_label="$LABEL"
