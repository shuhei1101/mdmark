"""secret NPM_TOKEN が無い状態で、PR #962 のマージの commit の develop-dist の実行が npm へプレリリースを公開したかを参照のみで確認する。"""

import http
import http.client
import json
import subprocess
import sys
import urllib.error
import urllib.request
from typing import cast

sys.dont_write_bytecode = True

REPO = "shuhei1101/mdmark"
PR_NUMBER = "962"
WORKFLOW = "develop-dist.yml"
PUBLISH_STEP = "npm へ公開する"
REGISTRY_URL = "https://registry.npmjs.org/mdmark"
# 1 回の読み取りの打ち切り（GitHub・npm の応答が数秒で返るのに対し余裕を持たせる）
TIMEOUT_SECONDS = 30
# develop のプレリリースのバージョンに入る短縮 SHA の長さ（`{X.Y.Z}-develop.g{短縮 SHA}`）
SHORT_SHA_LENGTH = 7


def gh_json(args: list[str]) -> object:
    """gh を実行して JSON の出力を返却する（失敗したら RuntimeError）。"""
    command = ["gh", *args]
    result = subprocess.run(
        command, capture_output=True, text=True, timeout=TIMEOUT_SECONDS, check=False
    )
    if result.returncode != 0:
        message = f"{' '.join(command)}: {result.stderr.strip()}"
        raise RuntimeError(message)
    return cast("object", json.loads(result.stdout or "null"))


def published_versions() -> list[str]:
    """npm に公開済みのバージョンを返却する（パッケージが無ければ空）。"""
    request = urllib.request.Request(REGISTRY_URL, headers={"Accept": "application/json"})
    try:
        response = cast(
            "http.client.HTTPResponse",
            urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS),  # noqa: S310 固定の https の URL
        )
    except urllib.error.HTTPError as error:
        if error.code == http.HTTPStatus.NOT_FOUND:
            return []
        raise
    with response:
        document = cast("object", json.loads(response.read()))
    if not isinstance(document, dict):
        return []
    versions = cast("dict[str, object]", document).get("versions")
    if not isinstance(versions, dict):
        return []
    return [str(name) for name in cast("dict[object, object]", versions)]


def main() -> int:
    failed = False

    # secret NPM_TOKEN が無いか（あれば公開はトークンで通り、trusted publishing の確認にならない）
    secrets = gh_json(["secret", "list", "--repo", REPO, "--json", "name"])
    names = [
        str(cast("dict[str, object]", entry).get("name"))
        for entry in cast("list[object]", secrets if isinstance(secrets, list) else [])
        if isinstance(entry, dict)
    ]
    if "NPM_TOKEN" in names:
        print("secret NPM_TOKEN の削除: failed")
        failed = True
    else:
        print("secret NPM_TOKEN の削除: ok")

    # PR のマージの commit
    pr = gh_json(["pr", "view", PR_NUMBER, "--repo", REPO, "--json", "mergeCommit"])
    merge_commit = (
        cast("dict[str, object]", pr).get("mergeCommit") if isinstance(pr, dict) else None
    )
    sha = (
        str(cast("dict[str, object]", merge_commit).get("oid", ""))
        if isinstance(merge_commit, dict)
        else ""
    )
    if sha == "":
        # まだマージされていない: 確認の時期の前
        print("マージの commit: failed")
        print(f"PR #{PR_NUMBER} がマージされていません")
        return 1
    print(f"マージの commit: {sha}")

    # マージの commit の push で起動した develop-dist の実行
    runs = gh_json(
        [
            "run",
            "list",
            "--repo",
            REPO,
            "--workflow",
            WORKFLOW,
            "--event",
            "push",
            "--commit",
            sha,
            "--json",
            "databaseId,status,conclusion,url",
            "--limit",
            "1",
        ]
    )
    run_list = cast("list[object]", runs if isinstance(runs, list) else [])
    if not run_list or not isinstance(run_list[0], dict):
        print("develop-dist の実行: failed")
        print("マージの commit の実行がありません")
        return 1
    run = cast("dict[str, object]", run_list[0])
    print(f"develop-dist の実行: {run.get('url')}（{run.get('status')}・{run.get('conclusion')}）")

    # step「npm へ公開する」の結果
    jobs = gh_json(["run", "view", str(run.get("databaseId")), "--repo", REPO, "--json", "jobs"])
    steps = [
        cast("dict[str, object]", step)
        for job in cast(
            "list[object]",
            cast("dict[str, object]", jobs).get("jobs", []) if isinstance(jobs, dict) else [],
        )
        if isinstance(job, dict)
        for step in cast("list[object]", cast("dict[str, object]", job).get("steps", []))
        if isinstance(step, dict)
    ]
    publish = [step for step in steps if step.get("name") == PUBLISH_STEP]
    if publish and publish[0].get("conclusion") == "success":
        print(f"step「{PUBLISH_STEP}」: ok")
    else:
        print(f"step「{PUBLISH_STEP}」: failed")
        failed = True

    # マージの commit のバージョンが公開されたか（後の push で dist-tags.develop は先へ進むため、versions で確認する）
    suffix = f"-develop.g{sha[:SHORT_SHA_LENGTH]}"
    matched = [version for version in published_versions() if version.endswith(suffix)]
    print(f"マージの commit のバージョン: {', '.join(matched) or 'なし'}")
    if matched:
        print("npm の develop: ok")
    else:
        print("npm の develop: failed")
        failed = True
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
