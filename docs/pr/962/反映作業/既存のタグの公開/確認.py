"""npm に v0.1.0〜v0.15.0 が全てあり、latest が 0.15.0 で、jsDelivr の npm の URL が配布物を返却するかを参照のみで確認する。"""

import http
import sys

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    CDN_URL,
    LATEST,
    REGISTRY_URL,
    TAGS,
    http_get,
    published_versions,
    report_failure,
)


def main() -> int:
    failed = False
    try:
        versions, dist_tags = published_versions()
    except RuntimeError as error:
        report_failure("npm のバージョン", f"GET {REGISTRY_URL}", str(error))
        return 1
    missing = [tag[1:] for tag in TAGS if tag[1:] not in versions]
    print(f"公開済みのバージョン: {', '.join(versions) if versions else 'なし'}")
    if missing:
        print(f"無いバージョン: {', '.join(missing)}")
        print("npm のバージョン: failed")
        failed = True
    else:
        print("npm のバージョン: ok")
    print(f"dist-tags.latest: {dist_tags.get('latest')}")
    if dist_tags.get("latest") == LATEST:
        print("npm の latest: ok")
    else:
        print("npm の latest: failed")
        failed = True
    try:
        status, _ = http_get(CDN_URL)
    except RuntimeError as error:
        report_failure("jsDelivr の配布物", f"GET {CDN_URL}", str(error))
        return 1
    print(f"GET {CDN_URL}: {status}")
    if status == http.HTTPStatus.OK:
        print("jsDelivr の配布物: ok")
    else:
        print("jsDelivr の配布物: failed")
        failed = True
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
