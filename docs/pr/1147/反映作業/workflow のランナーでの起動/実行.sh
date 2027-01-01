#!/bin/bash
# workflow 3 件を 4 回起動し、run の ID を tmp/pr1147/ に記録する。
# 記録した run が失敗していなければ、再実行しても起動しない
set -euo pipefail

REPO=shuhei1101/mdmark
WORK_BRANCH=chore/timeouts/measure-wait-limits
TEST_BRANCH=e2e-dist-1147
TEST_TAG=e2e-npm-1147
SOURCE_TAG=v0.17.1
LABEL=e2e-pr1147
NOT_BEFORE=20270101
STATE_DIR=tmp/pr1147
# 既定のブランチと異なる workflow のファイルを持つ commit への ref の作成には、ボットに無い workflow の権限が必要なため、ユーザー自身の認証を使用する
USER_GH=(env -u GH_TOKEN -u GH_CONFIG_DIR gh)

# スクリプト全体の上限（秒）。実行のコマンドの待ちの上限 600 秒に、10% の余裕を残した値
LIMIT_SEC=540

# 1 回の要求の上限（秒）を、外部の応答の下限値 60 秒と、全体の残り時間の短い方にする
request_sec() {
  local left=$((LIMIT_SEC - SECONDS))
  if [ "$left" -lt 1 ]; then left=1; fi
  if [ "$left" -gt 60 ]; then left=60; fi
  echo "$left"
}

# 再試行の前に待つ。1 回目の失敗の後は 2 秒、2 回目は 4 秒に、1 秒までのジッターを加える。残り時間が無ければ 1 を返却する
backoff() {
  if [ $((SECONDS + 5)) -ge "$LIMIT_SEC" ]; then return 1; fi
  sleep "$((2 ** $1)).$(printf '%03d' $((RANDOM % 1000)))"
}

# 残り時間の中でレートリミットが回復するなら待ち、しないなら回復の時刻を出して 1 を返却する
wait_rate_limit() {
  local reset wait
  reset=$(timeout -k 5 "$(request_sec)" gh api rate_limit --jq '[.resources[] | select(.remaining == 0) | .reset] | max // 0') || return 1
  if [ "$reset" -eq 0 ]; then return 1; fi
  wait=$((reset - $(date +%s) + 1))
  if [ "$wait" -gt $((LIMIT_SEC - SECONDS)) ]; then
    echo "レートリミットの回復: $(date -d "@$reset" '+%F %T %z')" >&2
    return 1
  fi
  if [ "$wait" -gt 0 ]; then sleep "$wait"; fi
}

# 参照のコマンドを 3 回まで試し、標準出力を返却する。3 回の要求と間隔の合計は最大約 190 秒で、全体の上限に収まる
try_read() {
  local n out err ok=1
  err=$(mktemp)
  for n in 1 2 3; do
    if out=$(timeout -k 5 "$(request_sec)" "$@" 2> "$err"); then
      ok=0
      break
    fi
    echo "$1 $2 の失敗（$n 回目）: $(cat "$err")" >&2
    if [ "$n" = 3 ]; then break; fi
    if grep -qi 'rate limit' "$err"; then
      wait_rate_limit || break
    elif grep -qE 'HTTP 4[0-9][0-9]' "$err"; then
      break
    else
      backoff "$n" || break
    fi
  done
  rm -f -- "${err:?}"
  if [ "$ok" = 0 ]; then printf '%s' "$out"; fi
  return "$ok"
}

fail() {
  echo "$1: failed"
  echo "$2" >&2
  exit 1
}

# 書き込みのコマンドを 3 回まで試す。失敗したら、再試行の前に、第 1 引数の関数で適用済みかを確認する
try_write() {
  local applied=$1 n
  shift
  for n in 1 2 3; do
    if timeout -k 5 "$(request_sec)" "$@" > /dev/null; then return 0; fi
    echo "$1 $2 の失敗（$n 回目）" >&2
    backoff "$n" || return 1
    if "$applied"; then return 0; fi
  done
  return 1
}

# ref が指す commit を sha に入れる。ref が無ければ空にし、参照に失敗したら停止する
read_remote_sha() {
  local out
  out=$(try_read git ls-remote origin "$1") || fail "$1 の参照" "リモートを参照できません"
  sha=${out%%[[:space:]]*}
}

label_exists() {
  local names
  names=$(try_read gh label list -R "$REPO" --search "$LABEL" --json name --jq '.[].name') || fail "ラベル $LABEL の参照" "ラベルを参照できません"
  grep -qx "$LABEL" <<< "$names"
}

# 前提確認
if [ $# -gt 1 ] || { [ $# -eq 1 ] && [ "$1" != "--dry-run" ]; }; then
  fail "前提確認" "引数は無しか --dry-run のみです"
fi
DRY_RUN=${1:-}
read_remote_sha "refs/heads/$WORK_BRANCH"
work_sha=$sha
[ -n "$work_sha" ] || fail "前提確認" "作業ブランチ $WORK_BRANCH がリモートにありません"
read_remote_sha "refs/tags/$SOURCE_TAG^{}"
if [ -z "$sha" ]; then read_remote_sha "refs/tags/$SOURCE_TAG"; fi
source_sha=$sha
[ -n "$source_sha" ] || fail "前提確認" "タグ $SOURCE_TAG がリモートにありません"
if [ "$DRY_RUN" != "--dry-run" ] && [ "$(date -u +%Y%m%d)" -lt "$NOT_BEFORE" ]; then
  fail "前提確認" "GitHub Actions の利用制限のため、2027-01-01 より前は起動しません"
fi
echo "前提確認: ok"

# 計画（--dry-run もここを通る）
create_label() {
  if label_exists; then
    echo "ラベル $LABEL の作成: skipped"
    return 0
  fi
  if [ "$DRY_RUN" != "--dry-run" ]; then
    try_write label_exists gh label create "$LABEL" -R "$REPO" --description "PR #1147 の workflow の確認用" || fail "ラベル $LABEL の作成" "作成できません"
  fi
  echo "ラベル $LABEL の作成: changed"
}

ref_exists() {
  read_remote_sha "$ref"
  [ -n "$sha" ]
}

# create_ref {ref} {commit} {gh のコマンド...}
create_ref() {
  local target=$2
  ref=$1
  shift 2
  if ref_exists; then
    echo "$ref の作成: skipped"
    return 0
  fi
  echo "$ref -> $target"
  if [ "$DRY_RUN" != "--dry-run" ]; then
    try_write ref_exists "$@" api "repos/$REPO/git/refs" -f ref="$ref" -f sha="$target" --silent || fail "$ref の作成" "作成できません"
  fi
  echo "$ref の作成: changed"
}

# 記録した run が、失敗していなければ 0 を返却する
has_run() {
  local conclusion
  [ -s "$STATE_DIR/$key" ] || return 1
  conclusion=$(try_read gh run view "$(cat "$STATE_DIR/$key")" -R "$REPO" --json conclusion --jq .conclusion) || fail "$key の run の参照" "run を参照できません"
  [ -z "$conclusion" ] || [ "$conclusion" = success ]
}

# workflow と ref が同じ手動の起動のうち、最も新しい run の ID を latest に入れる。無ければ 0 にする。
# test.yml の unit と integration は同じ ref のため、ほかの起動として記録した ID を除く
read_latest_run() {
  local ids known
  ids=$(try_read gh run list -R "$REPO" --workflow "$workflow" --event workflow_dispatch --branch "$branch" --limit 20 --json databaseId --jq '.[].databaseId') || fail "$key の run の検索" "run を検索できません"
  known=$(find "$STATE_DIR" -type f ! -name '*.before' ! -name "$key" -exec cat {} + 2> /dev/null || true)
  latest=$(grep -vxF -f <(printf '%s\n' "${known:-なし}") <<< "$ids" | sort -n | tail -n 1 || true)
  latest=${latest:-0}
}

record_run() {
  echo "$1" > "$STATE_DIR/$key"
  : > "$STATE_DIR/$key.before"
}

# 起動を要求する前より新しい run があれば、その ID を記録して 0 を返却する
adopt_run() {
  read_latest_run
  if [ "$latest" -le "$(cat "$STATE_DIR/$key.before")" ]; then return 1; fi
  if [ "$DRY_RUN" != "--dry-run" ]; then record_run "$latest"; fi
  echo "https://github.com/$REPO/actions/runs/$latest"
}

# 受け付けられた起動が検索に現れるまで、60 秒（外部の応答の下限値）を上限に 5 秒おきに検索する
wait_adopt_run() {
  local end=$((SECONDS + 60))
  until adopt_run; do
    if [ "$SECONDS" -ge "$end" ] || [ $((SECONDS + 5)) -ge "$LIMIT_SEC" ]; then return 1; fi
    sleep 5
  done
}

# dispatch {記録の名前} {workflow} {ref} {入力...}
dispatch() {
  local n url
  key=$1
  workflow=$2
  branch=$3
  shift 3
  if has_run; then
    echo "$key の起動: skipped"
    return 0
  fi
  # 前の実行が、起動を要求した後に ID を記録できずに終わった場合
  if [ -s "$STATE_DIR/$key.before" ] && adopt_run; then
    echo "$key の起動: skipped"
    return 0
  fi
  echo "gh workflow run $workflow --ref $branch $*"
  if [ "$DRY_RUN" != "--dry-run" ]; then
    mkdir -p "$STATE_DIR"
    # 端末と GitHub の時計の差に影響されないよう、起動時刻の代わりに、要求の前の最も新しい run の ID を記録する
    read_latest_run
    echo "$latest" > "$STATE_DIR/$key.before"
    for n in 1 2 3; do
      if url=$(timeout -k 5 "$(request_sec)" gh workflow run "$workflow" --ref "$branch" "$@" -R "$REPO" | grep -o 'https://[^ ]*/actions/runs/[0-9]*'); then
        record_run "${url##*/}"
        echo "$url"
        break
      fi
      echo "$key の起動の失敗（$n 回目）" >&2
      if wait_adopt_run; then break; fi
      if [ "$n" = 3 ] || ! backoff "$n"; then fail "$key の起動" "run を起動できません"; fi
    done
  fi
  echo "$key の起動: changed"
}

create_label
create_ref "refs/heads/$TEST_BRANCH" "$work_sha" gh
create_ref "refs/tags/$TEST_TAG" "$source_sha" "${USER_GH[@]}"
dispatch test-unit test.yml "$WORK_BRANCH" -f layer=unit
dispatch test-integration test.yml "$WORK_BRANCH" -f layer=integration -f paths="tests/integration vscode/tests/integration"
dispatch develop-dist develop-dist.yml develop -f ref="$TEST_BRANCH" -f test_registry=accept -f failure_label="$LABEL"
dispatch npm-publish npm-publish.yml develop -f tag="$TEST_TAG" -f version="${SOURCE_TAG#v}" -f test_registry=accept -f failure_label="$LABEL"
