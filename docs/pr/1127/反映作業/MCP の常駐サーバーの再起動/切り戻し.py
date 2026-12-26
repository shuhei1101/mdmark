"""再起動の前に稼働していた commit を固定して、常駐サーバーを起動する。"""

import json
import sys
from typing import cast

sys.dont_write_bytecode = True

from common import OVERRIDE_FILE, REPO, STATE_FILE, restart, running_commit  # noqa: E402


def main() -> int:
    """記録した commit を unit の上書きに記載し、再起動する。"""
    if not STATE_FILE.exists():
        print("稼働していた commit の記録: failed")
        print(f"{STATE_FILE} がありません")
        return 1
    record = cast("dict[str, str]", json.loads(STATE_FILE.read_text(encoding="utf-8")))
    commit = record["commit"]
    print(f"稼働していた commit の記録: ok（{commit}）")
    OVERRIDE_FILE.parent.mkdir(parents=True, exist_ok=True)
    _ = OVERRIDE_FILE.write_text(
        f"[Service]\nExecStart=\nExecStart=/bin/sh -c 'npx -y github:{REPO}#{commit} serve'\n",
        encoding="utf-8",
    )
    print(f"unit の上書き: changed（{OVERRIDE_FILE}）")
    if not restart():
        return 1
    current = running_commit()
    print(f"稼働中の commit: {'ok' if current == commit else 'failed'}（{current}）")
    return 0 if current == commit else 1


if __name__ == "__main__":
    sys.exit(main())
