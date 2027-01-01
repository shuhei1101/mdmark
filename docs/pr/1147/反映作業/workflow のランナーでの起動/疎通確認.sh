#!/bin/bash
set -euo pipefail

REPO=shuhei1101/mdmark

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

for name in gh git jq; do
  if command -v "$name" > /dev/null 2>&1; then
    echo "$name コマンド: ok"
  else
    echo "$name コマンド: failed"
    exit 1
  fi
done
for workflow in test.yml develop-dist.yml npm-publish.yml; do
  if state=$(try_read gh api "repos/$REPO/actions/workflows/$workflow" --jq .state) && [ "$state" = active ]; then
    echo "$workflow の参照: ok"
  else
    echo "$workflow の参照: failed"
    exit 1
  fi
done
# 確認用のタグの作成に使用する、ユーザー自身の認証の権限
if scopes=$(try_read env -u GH_TOKEN -u GH_CONFIG_DIR gh api -i user) && grep -i '^x-oauth-scopes:' <<< "$scopes" | grep -qw workflow; then
  echo "ユーザーの認証の workflow の権限: ok"
else
  echo "ユーザーの認証の workflow の権限: failed"
  exit 1
fi
