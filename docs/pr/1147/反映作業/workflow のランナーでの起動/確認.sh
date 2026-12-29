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

result() {
  echo "$1: $2"
  [ "$2" = ok ] || rc=1
}

end=$(($(date +%s) + WAIT_SEC))

# check_run {記録の名前} {所要時間の基準（秒）}
check_run() {
  local key=$1 max=$2 id info status conclusion sec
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
    if [ "$(date +%s)" -ge "$end" ]; then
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
    result "$key" ok
  else
    result "$key" failed
    return 1
  fi
}

# test.yml を起動した commit の workflow が、手元の作業ブランチのものと同じかを確認する
check_head() {
  local sha
  sha=$(gh run view "$(cat "$STATE_DIR/$1")" -R "$REPO" --json headSha --jq .headSha)
  echo "$1 の commit: $sha"
  if git diff --quiet "$sha" HEAD -- .github/workflows/test.yml; then
    result "$1 の workflow" ok
  else
    result "$1 の workflow" failed
  fi
}

check_run test-unit 10800 && check_head test-unit
check_run test-integration 10800 && check_head test-integration
if check_run develop-dist 2700; then
  count=$(gh run view "$(cat "$STATE_DIR/develop-dist")" -R "$REPO" --log | grep -c 'HTTP 200 throttled=false')
  echo "HTTP 200 の件数: $count"
  if [ "$count" -ge 1 ]; then result "キャッシュの削除" ok; else result "キャッシュの削除" failed; fi
fi
if check_run npm-publish 900; then
  dir=$(mktemp -d)
  gh run download "$(cat "$STATE_DIR/npm-publish")" -R "$REPO" -n npm-registry-state -D "$dir"
  latest=$(find "$dir" -name '*.json' -exec jq -r '."dist-tags".latest? // empty' {} + | sort -u)
  rm -rf "$dir"
  echo "dist-tags.latest: ${latest:-なし}"
  if [ "$latest" = "$VERSION" ]; then result "公開したバージョン" ok; else result "公開したバージョン" failed; fi
fi
if issues=$(gh issue list -R "$REPO" --state all --label "$LABEL" --json number --jq length) && [ "$issues" = 0 ]; then
  result "失敗の Issue" ok
else
  result "失敗の Issue" failed
fi
exit "$rc"
