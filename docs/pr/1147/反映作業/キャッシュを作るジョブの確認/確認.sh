#!/bin/bash
# PR #1147 のマージ以降で最新の、develop への push による test.yml の run を参照する
set -uo pipefail

REPO=shuhei1101/mdmark
# 所要時間の合格の基準（上限 20 分の半分）に、ランナーの割り当てを待つ 5 分を加えた値
WAIT_SEC=900
MAX_SEC=600

# スクリプト全体の上限（秒）。run の完了を待つ 900 秒に、その後の参照の 120 秒を加えた値
LIMIT_SEC=1020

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

if ! merged_at=$(try_read gh pr view 1147 -R "$REPO" --json mergedAt --jq '.mergedAt // empty') || [ -z "$merged_at" ]; then
  echo "PR のマージ: failed"
  exit 1
fi
echo "PR のマージ: ok"
while :; do
  run=$(timeout -k 5 60 gh run list -R "$REPO" --workflow test.yml --branch develop --event push --limit 10 --json databaseId,status,createdAt \
    | jq -r --arg from "$merged_at" '[.[] | select(.createdAt >= $from)][0] // empty | "\(.databaseId) \(.status)"')
  case "$run" in *" completed") break ;; esac
  if [ "$SECONDS" -ge "$WAIT_SEC" ]; then
    echo "ジョブ cache: failed"
    echo "run が $WAIT_SEC 秒以内に終わりません（${run:-run なし}）" >&2
    exit 1
  fi
  sleep 30
done
id=${run%% *}
job=$(try_read gh run view "$id" -R "$REPO" --json jobs --jq '.jobs[] | select(.name == "cache") | "\(.conclusion) \((.completedAt | fromdate) - (.startedAt | fromdate))"')
echo "https://github.com/$REPO/actions/runs/$id 結論と所要時間（秒）: ${job:-ジョブなし}"
if [ "${job%% *}" = success ] && [ "${job##* }" -le "$MAX_SEC" ]; then
  echo "ジョブ cache: ok"
else
  echo "ジョブ cache: failed"
  exit 1
fi
