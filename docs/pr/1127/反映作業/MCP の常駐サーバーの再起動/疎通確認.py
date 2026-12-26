"""常駐サーバーと GitHub に、読み取りのみでつながるかを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import UNIT, develop_has_change, is_updated, running_commit, server_version, systemctl  # noqa: E402


def main() -> int:
    """対象ごとの結果の行を出す。"""
    print(f"systemd の unit: ok（{UNIT} は {systemctl('is-active', UNIT)}）")
    print(f"MCP の初期化: ok（{server_version()}）")
    print(f"MCP の check: ok（変更は{'有効' if is_updated() else '未反映'}）")
    commit = running_commit()
    print(f"稼働中の commit: {'ok' if commit else 'failed'}（{commit}）")
    if develop_has_change():
        print("develop の配布物: ok")
        return 0 if commit else 1
    # マージの後の配布物の再作成が終わっていない
    print("develop の配布物: failed")
    print("develop の dist/cli.js に変更が入っていません。develop-dist の完了を確認してください")
    return 1


if __name__ == "__main__":
    sys.exit(main())
