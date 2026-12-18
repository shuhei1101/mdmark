"""AI Monitor の設定の mdmark の行に配布元の設定 distribution を追加する。"""

import shutil
import sys
import tempfile
from pathlib import Path
from typing import cast

sys.dont_write_bytecode = True

from common import (  # noqa: E402
    DISTRIBUTION,
    SETTINGS,
    backup_path,
    find_project,
    load_projects,
    plan,
    unified_diff,
    without_distribution,
)


def check_targets(names: set[object]) -> list[str]:
    """projects の名前に無い配布先を返却する。"""
    targets = cast("list[str]", DISTRIBUTION["targets"])
    return [t for t in targets if t not in names]


def apply(text: str, new_text: str) -> int:
    """検証 → 退避 → 置き換えの順に設定を書き換える。"""
    new_projects = load_projects(new_text)
    new_project = find_project(new_projects)
    # 追加した distribution と、それ以外が変わっていないことを確かめる
    if (
        new_project is None
        or new_project.get("distribution") != DISTRIBUTION
        or without_distribution(new_projects) != load_projects(text)
    ):
        print("検証: failed")
        return 1
    print("検証: ok")
    backup = backup_path()
    _ = shutil.copy2(SETTINGS, backup)
    print(f"バックアップ: changed（{backup}）")
    with tempfile.NamedTemporaryFile(
        "w", encoding="utf-8", dir=SETTINGS.parent, delete=False
    ) as tmp:
        _ = tmp.write(new_text)
    shutil.copymode(SETTINGS, tmp.name)
    _ = Path(tmp.name).replace(SETTINGS)
    print("配布元の設定の追加: changed")
    return 0


def main(argv: list[str]) -> int:
    """前提確認・計画・適用の順に配布元の設定を追加する。"""
    # 前提確認: 引数は無しか --dry-run だけ
    if argv not in ([], ["--dry-run"]):
        print("前提確認: failed")
        print(f"受け付けない引数: {argv}")
        return 1
    text = SETTINGS.read_text(encoding="utf-8")
    projects = load_projects(text)
    project = find_project(projects)
    if project is None:
        print("前提確認: failed")
        print(f"{SETTINGS} に mdmark の行がありません")
        return 1
    missing = check_targets({p.get("name") for p in projects})
    if missing:
        print("前提確認: failed")
        print(f"projects に無い配布先: {missing}")
        return 1
    print("前提確認: ok")

    # 計画: 既に同じ distribution があれば何もしない
    if project.get("distribution") == DISTRIBUTION:
        print("配布元の設定の追加: skipped")
        return 0
    if "distribution" in project:
        print("配布元の設定の追加: failed")
        print(f"mdmark の行に別の distribution があります: {project['distribution']}")
        return 1
    new_text = plan(text)
    print(unified_diff(text, new_text), end="")
    if argv == ["--dry-run"]:
        print("配布元の設定の追加: changed")
        return 0
    return apply(text, new_text)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
