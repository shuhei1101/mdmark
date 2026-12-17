"""端末の設定のファイル・端末の設定の API・配信元 mdmark の設定に、読み取りだけでつながるかを確認する。"""

import sys
from pathlib import Path

import common


def main() -> int:
    """対象ごとに 1 行の結果を出し、`failed` があれば 1 を返却する。"""
    failed = False
    # 端末の設定のファイルと、その中の配信元 mdmark の行
    if not common.SETTINGS.is_file():
        print("端末の設定のファイル: failed")
        print(f"{common.SETTINGS} がありません", file=sys.stderr)
        failed = True
    else:
        row = common.target_row(common.load_yaml(common.SETTINGS))
        if row is None:
            print("端末の設定のファイル: failed")
            print(f"{common.TARGET} の行がありません", file=sys.stderr)
            failed = True
        else:
            print("端末の設定のファイル: ok")
            # 配信元の設定（マージの後に direct_commit が入る）
            config = row["config"]
            configs = common.as_list(config) if common.is_list(config) else [config]
            missing = [c for c in configs if not Path(str(c)).is_file()]
            print("配信元の設定: " + ("failed" if missing else "ok"))
            if missing:
                print(f"{missing} がありません", file=sys.stderr)
                failed = True
    # 端末の設定の API と、配信元 mdmark の行
    try:
        status, body = common.request("GET", "/settings/sources")
        ok = status == common.HTTP_OK and common.api_row(body) is not None
        print("端末の設定の API: " + ("ok" if ok else "failed"))
        if not ok:
            print(f"GET /settings/sources: {status}", file=sys.stderr)
            failed = True
    except RuntimeError as error:
        print("端末の設定の API: failed")
        print(error, file=sys.stderr)
        failed = True
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
