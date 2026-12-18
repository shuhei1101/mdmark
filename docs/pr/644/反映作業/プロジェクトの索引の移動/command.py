"""反映作業のスクリプトが共有する、コマンドの完全なパスの解決。"""

import shutil


def command_path(name: str) -> str:
    """PATH の中のコマンド name の完全なパス。見つからなければ例外を投げる。"""
    path = shutil.which(name)
    if path is None:
        msg = f"{name} が PATH にありません"
        raise FileNotFoundError(msg)
    return path
