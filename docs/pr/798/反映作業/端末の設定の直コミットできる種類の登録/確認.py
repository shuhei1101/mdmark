"""配信元 mdmark の行が、配信元の設定の全ての種類を直コミットできる種類として持つかを観測する。"""

import sys

import common


def main() -> int:
    """観測した値を出し、合わなければ 1 を返却する。"""
    status, body = common.request("GET", "/settings/sources")
    row = common.api_row(body) if status == common.HTTP_OK else None
    if row is None:
        print("端末の設定の API: failed")
        print(f"GET /settings/sources: {status} {body}", file=sys.stderr)
        return 1
    expected = common.allowed_kinds(common.target_row(common.load_yaml(common.SETTINGS))) or []
    actual = common.write_api_kinds(row)
    failed = False
    ok = bool(expected) and actual == expected
    print(f"{common.TARGET} の writeApiKinds: {'ok' if ok else 'failed'}（{actual}）")
    failed = failed or not ok
    # 再読み込みの後も配信を続けているか
    served = row.get("status")
    ok = served == "serving"
    print(f"{common.TARGET} の状態: {'ok' if ok else 'failed'}（{served}）")
    failed = failed or not ok
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
