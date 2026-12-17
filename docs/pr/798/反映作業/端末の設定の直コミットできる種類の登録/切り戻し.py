"""実行で記録した最新の write_api_kinds を、配信元 mdmark の行へ送信し直す。"""

import sys

import common


def main() -> int:
    """記録した値を 1 行の変更で送信し、配信元を再読み込みさせる。"""
    backups = sorted(common.SETTINGS.parent.glob(f"{common.BACKUP_PREFIX}*.json"))
    # 記録が無い: 戻す元が無いので止める
    if not backups:
        print("記録した値: failed")
        print(
            f"{common.SETTINGS.parent} に {common.BACKUP_PREFIX}*.json がありません",
            file=sys.stderr,
        )
        return 1
    backup = backups[-1]
    recorded = common.load_json(backup.read_bytes())
    kinds: object = common.as_dict(recorded).get("write_api_kinds") or list[str]()
    print(f"記録した値: ok（{backup}: {kinds}）")
    status, body = common.request("GET", "/settings/sources")
    if status != common.HTTP_OK:
        print("直コミットできる種類の戻し: failed")
        print(f"GET /settings/sources: {status} {body}", file=sys.stderr)
        return 1
    status, result = common.request(
        "PATCH",
        f"/settings/sources/{common.TARGET}",
        {
            "expectedVersion": common.as_dict(body)["version"],
            "source": {"direct_commit": {"write_api_kinds": kinds}},
        },
    )
    if status != common.HTTP_OK:
        print("直コミットできる種類の戻し: failed")
        print(f"PATCH /settings/sources/{common.TARGET}: {status} {result}", file=sys.stderr)
        return 1
    print("直コミットできる種類の戻し: changed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
