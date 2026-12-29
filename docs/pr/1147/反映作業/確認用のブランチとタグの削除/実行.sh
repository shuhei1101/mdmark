#!/bin/bash
# 「workflow のランナーでの起動」が作成したブランチ・タグ・ラベルを削除し、確認用のラベルの Issue を閉じる
set -euo pipefail

REPO=shuhei1101/mdmark
LABEL=e2e-pr1147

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

label_exists() {
  local names
  names=$(try_read gh label list -R "$REPO" --search "$LABEL" --json name --jq '.[].name') || fail "ラベル $LABEL の参照" "ラベルを参照できません"
  grep -qx "$LABEL" <<< "$names"
}

# ref が無い場合のみ 0 を返却する。参照に失敗したら停止する
ref_absent() {
  local out
  out=$(try_read git ls-remote origin "refs/$ref") || fail "$ref の参照" "リモートを参照できません"
  [ -z "$out" ]
}

label_absent() {
  if label_exists; then return 1; fi
}

issue_closed() {
  local state
  state=$(try_read gh issue view "$number" -R "$REPO" --json state --jq .state) || fail "Issue #$number の参照" "Issue を参照できません"
  [ "$state" = CLOSED ]
}

# 前提確認
if [ $# -gt 1 ] || { [ $# -eq 1 ] && [ "$1" != "--dry-run" ]; }; then
  fail "前提確認" "引数は無しか --dry-run のみです"
fi
DRY_RUN=${1:-}
ref=heads/develop
if ref_absent; then fail "前提確認" "リモートに develop がありません"; fi
echo "前提確認: ok"

# 計画（--dry-run もここを通る）
delete_ref() {
  ref=$1
  if ref_absent; then
    echo "$ref の削除: skipped"
    return 0
  fi
  if [ "$DRY_RUN" != "--dry-run" ]; then
    try_write ref_absent gh api -X DELETE "repos/$REPO/git/refs/$ref" --silent || fail "$ref の削除" "削除できません"
  fi
  echo "$ref の削除: changed"
}

delete_ref heads/e2e-dist-1147
delete_ref tags/e2e-npm-1147
if label_absent; then
  echo "ラベル $LABEL の削除: skipped"
  exit 0
fi
numbers=$(try_read gh issue list -R "$REPO" --state open --label "$LABEL" --json number --jq '.[].number') || fail "ラベル $LABEL の Issue の参照" "Issue を参照できません"
for number in $numbers; do
  if [ "$DRY_RUN" != "--dry-run" ]; then
    try_write issue_closed gh issue close "$number" -R "$REPO" || fail "Issue #$number のクローズ" "閉じることができません"
  fi
  echo "Issue #$number のクローズ: changed"
done
if [ "$DRY_RUN" != "--dry-run" ]; then
  try_write label_absent gh label delete "$LABEL" -R "$REPO" --yes || fail "ラベル $LABEL の削除" "削除できません"
fi
echo "ラベル $LABEL の削除: changed"
