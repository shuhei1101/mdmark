"""配布元の設定の追加の各スクリプトが使用する対象と計画。"""

import datetime
import difflib
from pathlib import Path
from typing import cast

import yaml

# 書き換える AI Monitor の設定
SETTINGS = Path.home() / ".config/ai-monitor/settings.yaml"
# 配布元にする監視対象の名前
PROJECT_NAME = "mdmark"
# 追加する配布元の設定
DISTRIBUTION: dict[str, object] = {
    "targets": [
        "ai-monitor",
        "aituber",
        "dev-docs",
        "gui-support",
        "knowledge",
        "mindstella",
        "project-index",
    ],
    "display_name": "mdmark",
    "compliance_file": "mdmark-version.ini",
}
# 実行スクリプトが取るバックアップの名前の末尾（切り戻しが探す）
BACKUP_SUFFIX = "-pr959"

type Project = dict[str, object]


def load_projects(text: str) -> list[Project]:
    """設定の本文から projects の並びを取り出す。"""
    document = cast("dict[str, object]", yaml.safe_load(text))
    return cast("list[Project]", document["projects"])


def find_project(projects: list[Project]) -> Project | None:
    """projects から配布元にする監視対象の行を探す。"""
    return next((p for p in projects if p.get("name") == PROJECT_NAME), None)


def without_distribution(projects: list[Project]) -> list[Project]:
    """projects の mdmark の行から distribution を除外した並びを返却する。"""
    return [
        {k: v for k, v in p.items() if k != "distribution"} if p.get("name") == PROJECT_NAME else p
        for p in projects
    ]


def plan(text: str) -> str:
    """mdmark の行の末尾に distribution を追加した設定の本文を返却する。"""
    lines = text.splitlines(keepends=True)
    start = next(i for i, line in enumerate(lines) if line.rstrip() == f"- name: {PROJECT_NAME}")
    # 行の終わり: 字下げした行と空行が続く間
    end = start + 1
    while end < len(lines) and (lines[end].startswith("  ") or lines[end].strip() == ""):
        end += 1
    # 末尾の空行の前に追加する
    while end > start + 1 and lines[end - 1].strip() == "":
        end -= 1
    block = yaml.safe_dump({"distribution": DISTRIBUTION}, allow_unicode=True, sort_keys=False)
    added = ["  " + line + "\n" for line in block.splitlines()]
    return "".join(lines[:end] + added + lines[end:])


def unified_diff(before: str, after: str) -> str:
    """設定ファイルの差分を、見出しを対象のパスにして返却する。"""
    return "".join(
        difflib.unified_diff(
            before.splitlines(keepends=True),
            after.splitlines(keepends=True),
            fromfile=str(SETTINGS),
            tofile=str(SETTINGS),
        )
    )


def backup_path() -> Path:
    """今の時刻（端末のタイムゾーン）のバックアップのパスを返却する。"""
    stamp = datetime.datetime.now().astimezone().strftime("%Y%m%d-%H%M%S")
    return SETTINGS.with_name(f"{SETTINGS.name}.bak-{stamp}{BACKUP_SUFFIX}")
