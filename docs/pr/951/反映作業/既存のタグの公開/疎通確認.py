"""既存のタグの公開が触る GitHub（タグ・workflow）と npm の registry に、読み取りのみでつながるかを確認する。"""

import http
import sys

sys.dont_write_bytecode = True

from common import REGISTRY_URL, REPO, TAGS, WORKFLOW, http_get, report_failure, run  # noqa: E402


def main() -> int:
    failed = False
    command = ["gh", "api", f"repos/{REPO}/actions/workflows/{WORKFLOW}", "--jq", ".state"]
    result = run(command)
    if result.returncode == 0 and result.stdout.strip() == "active":
        print("GitHub の公開の workflow: ok")
    else:
        report_failure("GitHub の公開の workflow", command, result.stderr or result.stdout)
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
