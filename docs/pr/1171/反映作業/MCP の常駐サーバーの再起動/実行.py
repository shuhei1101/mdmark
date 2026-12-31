"""MCP の常駐サーバーを再起動し、develop の最新の配布物で稼働させる。"""

import json
import sys

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    NO_RESPONSE,
    OVERRIDE_FILE,
    STATE_FILE,
    UNIT,
    UPDATED,
    develop_has_change,
    probe,
    recorded_commit,
    restart,
    running_commit,
    systemctl,
)


def main(argv: list[str]) -> int:
    """前提確認・計画・適用の順に実行する。"""
    # 前提確認
    if argv not in ([], ["--dry-run"]):
        print("前提確認: failed")
        return 1
    active = systemctl("show", UNIT, "--property=ActiveState", "--value") == "active"
    # 停止中か、active でも応答が無い（前の実行が起動の待ちで打ち切られた）場合は、起動へ進む
    status = probe() if active else NO_RESPONSE
    print(f"稼働中のプロセスの判定: ok（{status}）")
    if status == UPDATED:
        print("常駐サーバーの再起動: skipped")
        return 0
    if not develop_has_change():
        print("前提確認: failed")
        print(
            "develop の dist/viewer.js に変更が入っていません。develop-dist の完了の後に実行してください"
        )
        return 1
    # 応答が無い場合は稼働中の commit を求められないため、前の実行の記録を切り戻し先として残す
    commit = recorded_commit() if status == NO_RESPONSE else running_commit()
    if status != NO_RESPONSE and commit == "":
        print("前提確認: failed")
        print("稼働中の commit を取得できないため、切り戻せません")
        return 1
    print("前提確認: ok")

    # 計画（--dry-run もここを通る）
    print(f"再起動する対象: {UNIT}（切り戻し先の commit: {commit or 'なし'}）")
    if argv:
        print("常駐サーバーの再起動: changed")
        return 0

    # 適用: 切り戻しに使用する commit を記録してから再起動する
    if commit:
        STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        _ = STATE_FILE.write_text(json.dumps({"commit": commit}) + "\n", encoding="utf-8")
        print(f"稼働していた commit の記録: changed（{STATE_FILE}）")
    OVERRIDE_FILE.unlink(missing_ok=True)
    if not restart():
        return 1
    print("常駐サーバーの再起動: changed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
