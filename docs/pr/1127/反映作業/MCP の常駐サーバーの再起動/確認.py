"""稼働中の常駐サーバーが、`id:` のリンク先の点検の設定を適用するかを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import UNIT, UPDATED, probe, server_version, systemctl  # noqa: E402


def main() -> int:
    """unit の状態と、MCP の check の結果を観測する。"""
    state = systemctl("show", UNIT, "--property=ActiveState", "--value")
    print(f"unit の状態: {'ok' if state == 'active' else 'failed'}（{state}）")
    if state != "active":
        return 1
    status = probe()
    if status != UPDATED:
        print(f"id: のリンク先の警告: failed（{status}）")
        return 1
    print(f"id: のリンク先の警告: ok（{server_version()}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
