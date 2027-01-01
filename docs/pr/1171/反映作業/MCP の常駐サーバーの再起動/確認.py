"""稼働中の常駐サーバーが、はみ出すラベルを図の大きさに含めるモジュールを HTML に埋めるかを確認する。"""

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
        print(f"はみ出すラベルを含めるモジュール: failed（{status}）")
        return 1
    print(f"はみ出すラベルを含めるモジュール: ok（{server_version()}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
