"""実行スクリプトが取った最新のバックアップから AI Monitor の設定を戻す。"""

import shutil
import sys

sys.dont_write_bytecode = True

from common import BACKUP_SUFFIX, SETTINGS  # noqa: E402


def main() -> int:
    """最新のバックアップを設定へ書き戻す。"""
    backups = sorted(SETTINGS.parent.glob(f"{SETTINGS.name}.bak-*{BACKUP_SUFFIX}"))
    if not backups:
        print("退避したファイル: failed")
        return 1
    _ = shutil.copy2(backups[-1], SETTINGS)
    print(f"設定の書き戻し: changed（{backups[-1]}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
