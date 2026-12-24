"""計測用にコピーしたワークスペースの記録を、一定の間隔で書き換える。元のワークスペースは対象にしない。"""

import re
import threading
from pathlib import Path

# 計測用のコピーの直下に配置するファイル。無いフォルダは書き換えない
COPY_MARKER = ".mdmark-poc-copy"
# 書き換えの間隔（最も集中した 30 秒に 6 回の配信があった値から）
INTERVAL_SEC = 5.0
# 書き込みを止め忘れた場合に自動で止める秒数
LIMIT_SEC = 300.0
SUMMARY = re.compile(r"(?m)^(  summary: )(?:計測 \d+ )?")


class Writer:
    """コピーのスレッドの 1 件の概要を書き換え続ける。"""

    def __init__(self, workspace: Path) -> None:
        if not (workspace / COPY_MARKER).is_file():
            raise ValueError(f"計測用のコピーではない: {workspace}")
        self._threads = workspace / ".mindstella" / "threads.yaml"
        self._stop: threading.Event | None = None
        self._guard = threading.Lock()
        self.count = 0

    def write_once(self) -> None:
        """最初のスレッドの概要の頭の番号を増やし、置き換えて保存する。"""
        self.count += 1
        text = SUMMARY.sub(rf"\g<1>計測 {self.count} ", self._threads.read_text(encoding="utf-8"), count=1)
        temporary = self._threads.with_suffix(".tmp")
        temporary.write_text(text, encoding="utf-8")
        temporary.replace(self._threads)

    def start(self) -> None:
        """書き換えを始める（前の書き換えは止める）。"""
        with self._guard:
            self._halt()
            self.count = 0
            stop = threading.Event()
            self._stop = stop
            threading.Thread(target=self._run, args=(stop,), daemon=True).start()

    def stop(self) -> int:
        """書き換えを止め、書き換えた回数を返却する。"""
        with self._guard:
            self._halt()
            count, self.count = self.count, 0
            return count

    def _halt(self) -> None:
        if self._stop is not None:
            self._stop.set()
            self._stop = None

    def _run(self, stop: threading.Event) -> None:
        elapsed = 0.0
        while elapsed < LIMIT_SEC and not stop.wait(INTERVAL_SEC):
            self.write_once()
            elapsed += INTERVAL_SEC
