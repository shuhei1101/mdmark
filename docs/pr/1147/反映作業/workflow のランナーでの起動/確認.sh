#!/bin/bash
# 起動した 4 つの run の完了を待ち、結論・所要時間・ログ・成果物を確認する
set -uo pipefail

REPO=shuhei1101/mdmark
VERSION=0.17.1
LABEL=e2e-pr1147
STATE_DIR=tmp/pr1147
# 所要時間の合格の基準（ジョブの上限 360 分の半分）に、ランナーの割り当てを待つ 5 分を加えた値
WAIT_SEC=11100
rc=0

# スクリプト全体の上限（秒）。run の完了を待つ 11,100 秒に、その後のログと成果物の参照の 300 秒を加えた値
LIMIT_SEC=11400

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

# result {項目} {判定のコマンド...}
result() {
  local name=$1
  shift
  if "$@" > /dev/null; then
    echo "$name: ok"
  else
    echo "$name: failed"
    rc=1
  fi
}

# check_run {記録の名前} {所要時間の基準（秒）}。run の ID を id、情報を info に入れる
check_run() {
  local key=$1 max=$2 status conclusion sec
  if [ ! -s "$STATE_DIR/$key" ]; then
    echo "$key: failed"
    echo "run の記録 $STATE_DIR/$key がありません" >&2
    rc=1
    return 1
  fi
  id=$(cat "$STATE_DIR/$key")
  while :; do
    info=$(timeout -k 5 60 gh run view "$id" -R "$REPO" --json status,conclusion,headSha,jobs)
    status=$(jq -r '.status // empty' <<< "$info")
    [ "$status" = completed ] && break
    if [ "$SECONDS" -ge "$WAIT_SEC" ]; then
      echo "$key: failed"
      echo "run $id が $WAIT_SEC 秒以内に終わりません（状態: ${status:-取得できません}）" >&2
      rc=1
      return 1
    fi
    sleep 30
  done
  conclusion=$(jq -r .conclusion <<< "$info")
  sec=$(jq '[.jobs[] | select(.conclusion != "skipped") | (.completedAt | fromdate) - (.startedAt | fromdate)] | max // 0' <<< "$info")
  echo "https://github.com/$REPO/actions/runs/$id 結論 $conclusion・所要時間 $sec 秒（基準 $max 秒）"
  if [ "$conclusion" = success ] && [ "$sec" -le "$max" ]; then
    echo "$key: ok"
  else
    echo "$key: failed"
    rc=1
    return 1
  fi
}

step_succeeded() {
  jq -e --arg step "$1" 'any(.jobs[].steps[]?; .name == $step and .conclusion == "success")' <<< "$info"
}

# test.yml を起動した commit の workflow が手元の作業ブランチのものと同じで、指定した step が成功したかを確認する
check_test() {
  local key=$1 sha step
  shift
  sha=$(jq -r .headSha <<< "$info")
  echo "$key の commit: $sha"
  result "$key の workflow" git diff --quiet "$sha" HEAD -- .github/workflows/test.yml
  for step in "$@"; do
    result "$key の step「$step」" step_succeeded "$step"
  done
}

if check_run test-unit 10800; then
  check_test test-unit "単体テストを回す"
fi
if check_run test-integration 10800; then
  check_test test-integration "結合テストを回す" "VS Code 拡張機能の結合テストを回す"
fi
if check_run develop-dist 2700; then
  log=$(try_read gh run view "$id" -R "$REPO" --log)
  result "develop-dist の対象のブランチ" grep e2e-dist-1147 <<< "$log"
  count=$(grep -c 'HTTP 200 throttled=false' <<< "$log")
  echo "HTTP 200 の件数: $count"
  result "キャッシュの削除" [ "$count" -ge 1 ]
fi
if check_run npm-publish 900; then
  log=$(try_read gh run view "$id" -R "$REPO" --log)
  result "npm-publish の対象のタグ" grep e2e-npm-1147 <<< "$log"
  dir=$(mktemp -d)
  try_read gh run download "$id" -R "$REPO" -n npm-registry-state -D "$dir"
  latest=$(find "$dir" -name '*.json' -exec jq -r '."dist-tags".latest? // empty' {} + | sort -u)
  rm -rf -- "${dir:?}"
  echo "dist-tags.latest: ${latest:-なし}"
  result "公開したバージョン" [ "$latest" = "$VERSION" ]
fi
issues=$(try_read gh issue list -R "$REPO" --state all --label "$LABEL" --json number --jq length)
result "失敗の Issue" [ "$issues" = 0 ]
exit "$rc"
