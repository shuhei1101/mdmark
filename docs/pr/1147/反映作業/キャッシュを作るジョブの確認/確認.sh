#!/bin/bash
# PR #1147 のマージ以降で最新の、develop への push による test.yml の run を参照する
set -uo pipefail

REPO=shuhei1101/mdmark
# 所要時間の合格の基準（上限 20 分の半分）に、ランナーの割り当てを待つ 5 分を加えた値
WAIT_SEC=900
MAX_SEC=600

merged_at=$(gh pr view 1147 -R "$REPO" --json mergedAt --jq '.mergedAt // empty')
if [ -z "$merged_at" ]; then
  echo "PR のマージ: failed"
  exit 1
fi
echo "PR のマージ: ok"
end=$(($(date +%s) + WAIT_SEC))
while :; do
  run=$(timeout -k 5 60 gh run list -R "$REPO" --workflow test.yml --branch develop --event push --limit 10 --json databaseId,status,createdAt \
    | jq -r --arg from "$merged_at" '[.[] | select(.createdAt >= $from)][0] // empty | "\(.databaseId) \(.status)"')
  case "$run" in *" completed") break ;; esac
  if [ "$(date +%s)" -ge "$end" ]; then
    echo "ジョブ cache: failed"
    echo "run が $WAIT_SEC 秒以内に終わりません（${run:-run なし}）" >&2
    exit 1
  fi
  sleep 30
done
id=${run%% *}
job=$(gh run view "$id" -R "$REPO" --json jobs --jq '.jobs[] | select(.name == "cache") | "\(.conclusion) \((.completedAt | fromdate) - (.startedAt | fromdate))"')
echo "https://github.com/$REPO/actions/runs/$id 結論と所要時間（秒）: ${job:-ジョブなし}"
if [ "${job%% *}" = success ] && [ "${job##* }" -le "$MAX_SEC" ]; then
  echo "ジョブ cache: ok"
else
  echo "ジョブ cache: failed"
  exit 1
fi
