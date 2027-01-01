"""常駐サーバーと GitHub に、読み取りのみでつながるかを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    NO_RESPONSE,
    UNIT,
    develop_has_change,
    probe,
    recorded_commit,
    running_commit,
    server_version,
    systemctl,
)


def main() -> int:
    """対象ごとの結果の行を出す。"""
    state = systemctl("show", UNIT, "--property=ActiveState", "--value")
    print(f"systemd の unit: ok（{UNIT} は {state}）")
    status = probe()
    if status == NO_RESPONSE:
        # 前の実行が起動の待ちで打ち切られた後は、記録した commit があれば再実行へ進む
        commit = recorded_commit()
        print(
            f"MCP の応答: {'ok' if commit else 'failed'}（応答なし。前の実行の記録: {commit or 'なし'}）"
        )
    else:
        print(f"MCP の応答: ok（{server_version()}。変更は{status}）")
        commit = running_commit()
        print(f"稼働中の commit: {'ok' if commit else 'failed'}（{commit}）")
    if develop_has_change():
        print("develop の配布物: ok")
        return 0 if commit else 1
    # マージの後の配布物の再作成が終わっていない
    print("develop の配布物: failed")
    print("develop の dist/viewer.js に変更が入っていません。develop-dist の完了を確認してください")
    return 1


if __name__ == "__main__":
    sys.exit(main())
