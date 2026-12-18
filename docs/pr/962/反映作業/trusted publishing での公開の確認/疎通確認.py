"""trusted publishing での公開の確認が触る GitHub（secret・workflow・develop の配布物）と npm の registry に、読み取りのみでつながるかを確認する。"""

import sys

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    REGISTRY_URL,
    REPO,
    WORKFLOW,
    develop_npm_version,
    has_npm_token,
    published_versions,
    report_failure,
    run,
)


def main() -> int:
    failed = False
    command = ["gh", "api", f"repos/{REPO}/actions/workflows/{WORKFLOW}", "--jq", ".state"]
    result = run(command)
    if result.returncode == 0 and result.stdout.strip() == "active":
        print("GitHub の develop の配布物の再作成の workflow: ok")
    else:
        report_failure(
            "GitHub の develop の配布物の再作成の workflow", command, result.stderr or result.stdout
        )
        failed = True

    # secret NPM_TOKEN が残っていれば公開はトークンで通り、trusted publishing の確認にならない
    try:
        token = has_npm_token()
    except RuntimeError as error:
        report_failure("secret NPM_TOKEN の削除", f"gh secret list --repo {REPO}", str(error))
        return 1
    if token:
        # 削除の前: 反映作業「npm の trusted publishing の登録」を先に済ませる
        report_failure(
            "secret NPM_TOKEN の削除", f"gh secret list --repo {REPO}", "NPM_TOKEN が残っています"
        )
        failed = True
    else:
        print("secret NPM_TOKEN の削除: ok")

    try:
        print(f"develop の配布物のバージョン: {develop_npm_version()}")
        print(f"npm の公開済みのバージョンの数: {len(published_versions())}")
    except (RuntimeError, OSError) as error:
        report_failure("develop の配布物と npm の registry", f"GET {REGISTRY_URL}", str(error))
        return 1
    print("develop の配布物と npm の registry: ok")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
