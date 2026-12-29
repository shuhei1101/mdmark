"""develop の配布物の再作成が触る GitHub へ、読み取りのみでつながるかを確認する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import common  # noqa: E402 sys.path への追加の後に読み込む


def main() -> int:
    """疎通確認の全体を実行し、終了コードを返却する。"""
    path = f"repos/{common.REPO}/actions/workflows/{common.WORKFLOW}"
    state = common.gh(["api", path, "--jq", ".state"]).strip()
    run = common.latest_run("develop")
    results = [
        common.report("workflow の状態", ok=state == "active", detail=state),
        common.report("develop の実行の一覧", ok=run is not None, detail=str(run)),
    ]
    return 0 if all(results) else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except common.CommandError as error:
        print("GitHub: failed")
        print(error)
        sys.exit(1)
