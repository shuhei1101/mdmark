"""確認用の資源の片付けが触る GitHub へ、読み取りのみでつながるかを確認する。"""

import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import common  # noqa: E402 sys.path への追加の後に読み込む

if __name__ == "__main__":
    try:
        common.report("GitHub", ok=True, detail=f"確認用のラベル: {common.label_exists()}")
    except common.CommandError as error:
        print("GitHub: failed")
        print(error)
        sys.exit(1)
