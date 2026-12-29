"""PR #1155 のマージの commit を含む develop-dist の実行が成功し、npm とサイトの読み込み先がそのバージョンになったかを、参照のみで確認する。"""

import json
import re
import sys
from pathlib import Path
from typing import cast

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import common  # noqa: E402 sys.path への追加の後に読み込む

PACKAGE = "@shuhei_nishikawa/mdmark"
# run の完了を待つ上限（開発コマンドの、run の待ちの上限と同じ 25 分）
RUN_LIMIT_SECONDS = 25 * 60
CONFIG_VERSION = re.compile(r"^\s+version:\s*[\"']?(\d+\.\d+\.\d+-develop\.g([0-9a-f]+))", re.M)


def contains(commit: str, base: str) -> bool:
    """commit が base を含むかを返却する。"""
    path = f"repos/{common.REPO}/compare/{base}...{commit}"
    return common.gh(["api", path, "--jq", ".status"]).strip() in {"ahead", "identical"}


def main() -> int:
    """確認の全体を実行し、終了コードを返却する。"""
    # PR のマージの commit
    args = ["pr", "view", common.PR_NUMBER, "-R", common.REPO, "--json", "mergeCommit"]
    sha = str(common.record(common.record(common.gh_json(args)).get("mergeCommit")).get("oid", ""))
    if sha == "":
        # まだマージされていない: 確認の時期の前
        common.report("マージの commit", ok=False, detail="PR #1155 がマージされていません")
        return 1
    common.report("マージの commit", ok=True, detail=sha)

    # 後の push が同じ ref の前の実行を止めるため、マージの commit を含む最新の実行で判定する
    def finished() -> dict[str, object] | None:
        run = common.latest_run("develop")
        done = run is not None and run.get("status") == "completed"
        return run if done and run and contains(str(run.get("headSha")), sha) else None

    run = common.wait_until(finished, RUN_LIMIT_SECONDS)
    if run is None:
        detail = (
            f"25 分以内に、マージの commit を含む実行が完了しません: {common.latest_run('develop')}"
        )
        common.report("develop-dist の実行", ok=False, detail=detail)
        return 1
    detail = f"{run.get('url')}（{run.get('conclusion')}）"
    results = [
        common.report("develop-dist の実行", ok=run.get("conclusion") == "success", detail=detail)
    ]

    # npm の dist-tag と、develop のサイトの読み込み先
    tags = common.record(
        cast(
            "object",
            json.loads(common.fetch(f"https://registry.npmjs.org/-/package/{PACKAGE}/dist-tags")),
        )
    )
    published = str(tags.get("develop"))
    path = f"repos/{common.REPO}/contents/docs/_config.yml?ref=develop"
    config = common.gh(["api", path, "-H", "Accept: application/vnd.github.raw"])
    matched = CONFIG_VERSION.search(config)
    version = matched.group(1) if matched else ""
    detail = f"dist-tags.develop: {published}・mdmark.version: {version or 'なし'}"
    results.append(
        common.report(
            "npm とサイトの読み込み先", ok=version != "" and version == published, detail=detail
        )
    )
    # バージョンの短縮 SHA の commit が、マージの commit を含むか
    built = matched.group(2) if matched else ""
    included = built != "" and contains(built, sha)
    results.append(
        common.report(
            "公開したバージョンの commit",
            ok=included,
            detail=f"{built or 'なし'}（マージの commit: {sha}）",
        )
    )
    return 0 if all(results) else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except common.CommandError as error:
        print("読み取り: failed")
        print(error)
        sys.exit(1)
