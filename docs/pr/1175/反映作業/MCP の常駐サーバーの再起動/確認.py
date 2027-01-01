"""稼働中の常駐サーバーが、参加者の行の位置を印刷で図の上端に戻す CSS を HTML に埋めるかを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import UNIT, UPDATED, probe, server_version, systemctl  # noqa: E402


def main() -> int:
    """unit の状態と、MCP の export_html の結果を観測する。"""
    state = systemctl("show", UNIT, "--property=ActiveState", "--value")
    print(f"unit の状態: {'ok' if state == 'active' else 'failed'}（{state}）")
    if state != "active":
        return 1
    status = probe()
    if status != UPDATED:
        print(f"印刷で参加者の行を戻す CSS: failed（{status}）")
        return 1
    print(f"印刷で参加者の行を戻す CSS: ok（{server_version()}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
