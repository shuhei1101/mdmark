"""稼働中の常駐サーバーが、`id:` のリンク先の点検の設定を適用するかを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import UNIT, is_updated, server_version, systemctl  # noqa: E402


def main() -> int:
    """unit の状態と、MCP の check の結果を観測する。"""
    state = systemctl("show", UNIT, "--property=ActiveState", "--value")
    print(f"unit の状態: {'ok' if state == 'active' else 'failed'}（{state}）")
    if state != "active":
        return 1
    updated = is_updated()
    print(f"id: のリンク先の警告: {'ok' if updated else 'failed'}（{server_version()}）")
    return 0 if updated else 1


if __name__ == "__main__":
    sys.exit(main())
