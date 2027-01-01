"""手動の起動での再試行の確認が触る GitHub へ、読み取りのみでつながるかを確認する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import common  # noqa: E402 sys.path への追加の後に読み込む


def main() -> int:
    """疎通確認の全体を実行し、終了コードを返却する。"""
    # develop の workflow が test_purge の入力を持つか（マージの前は失敗する）
    path = f"repos/{common.REPO}/contents/.github/workflows/{common.WORKFLOW}?ref=develop"
    workflow = common.gh(["api", path, "-H", "Accept: application/vnd.github.raw"])
    state = common.gh(
        ["api", f"repos/{common.REPO}/actions/workflows/{common.WORKFLOW}", "--jq", ".state"]
    ).strip()
    results = [
        common.report("workflow の状態", ok=state == "active", detail=state),
        common.report(
            "workflow の入力 test_purge",
            ok="test_purge:" in workflow,
            detail="develop の workflow の内容で判定",
        ),
    ]
    return 0 if all(results) else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except common.CommandError as error:
        print("GitHub: failed")
        print(error)
        sys.exit(1)
