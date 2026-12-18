"""既存のタグの公開が触る GitHub（secret・タグ・workflow）と npm の registry に、読み取りのみでつながるかを確認する。"""

import http
import json
import sys
from typing import cast

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    OLD_TOKEN_UPDATED_AT,
    REGISTRY_URL,
    REPO,
    TAGS,
    WORKFLOW,
    http_get,
    report_failure,
    run,
)


def token_updated_at() -> tuple[str, str]:
    """secret NPM_TOKEN の更新時刻と、取得に失敗した場合の stderr を返却する（無ければ空文字）。"""
    command = ["gh", "secret", "list", "--repo", REPO, "--json", "name,updatedAt"]
    result = run(command)
    if result.returncode != 0:
        return "", result.stderr
    secrets = cast("object", json.loads(result.stdout or "[]"))
    if not isinstance(secrets, list):
        return "", ""
    for entry in cast("list[object]", secrets):
        if isinstance(entry, dict):
            fields = cast("dict[str, object]", entry)
            if fields.get("name") == "NPM_TOKEN":
                return str(fields.get("updatedAt", "")), ""
    return "", ""


def main() -> int:
    failed = False
    command = ["gh", "api", f"repos/{REPO}/actions/workflows/{WORKFLOW}", "--jq", ".state"]
    result = run(command)
    if result.returncode == 0 and result.stdout.strip() == "active":
        print("GitHub の公開の workflow: ok")
    else:
        report_failure("GitHub の公開の workflow", command, result.stderr or result.stdout)
        failed = True

    # 2FA を回避できないトークンのままでは公開が 403 で止まるため、再登録された後かを確認する
    updated_at, stderr = token_updated_at()
    print(f"secret NPM_TOKEN の更新時刻: {updated_at or 'なし'}")
    if updated_at > OLD_TOKEN_UPDATED_AT:
        # 再登録の後: 公開に進める
        print("secret NPM_TOKEN の再登録: ok")
    else:
        # 未登録か再登録の前: 反映作業「npm の公開の認証の再登録」を先に済ませる
        report_failure(
            "secret NPM_TOKEN の再登録",
            f"gh secret list --repo {REPO} --json name,updatedAt",
            stderr or f"{OLD_TOKEN_UPDATED_AT} より後の更新時刻が要ります",
        )
        failed = True

    command = ["git", "ls-remote", "--tags", f"https://github.com/{REPO}.git", "v0.*.0"]
    result = run(command)
    found = {
        line.split("refs/tags/")[-1] for line in result.stdout.splitlines() if "^{}" not in line
    }
    missing = [tag for tag in TAGS if tag not in found]
    if result.returncode == 0 and not missing:
        print("GitHub のタグ: ok")
    else:
        report_failure("GitHub のタグ", command, result.stderr or f"無いタグ: {', '.join(missing)}")
        failed = True

    try:
        status, _ = http_get(REGISTRY_URL)
    except RuntimeError as error:
        report_failure("npm の registry", f"GET {REGISTRY_URL}", str(error))
        return 1
    if status in (http.HTTPStatus.OK, http.HTTPStatus.NOT_FOUND):
        print("npm の registry: ok")
    else:
        report_failure("npm の registry", f"GET {REGISTRY_URL}", f"HTTP {status}")
        failed = True
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
