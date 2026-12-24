"""計測ページ・develop の配布物・合成した動画と音声を配信し、計測の結果を受け取る。

MindStella の `files_serve.py` と同じ応答（Accept-Ranges・206・ETag・Cache-Control）を返却する。
`/media/{token}/{full|small}/{名前}` の ETag は token を含むため、token を変えるとキャッシュなしの初回になる。
"""

import argparse
import json
import re
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from 書き込み import Writer

TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".mp4": "video/mp4",
    ".mp3": "audio/mpeg",
}
CHUNK = 256 * 1024
MAX_BODY = 1024 * 1024
MEDIA = re.compile(r"/media/([A-Za-z0-9-]+)/((?:full|small)/[av]\d\d\.mp[34])")
RANGE = re.compile(r"bytes=(\d*)-(\d*)")


def build_handler(pages: Path, dist: Path, media: Path, results: Path, writer: Writer | None) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def _resolve(self, path: str) -> tuple[Path, str] | None:
            """URL のパスから、ファイルと ETag に加える値を返却する。"""
            found = MEDIA.fullmatch(path)
            if found:
                return media / found[2], found[1]
            root, relative = (dist, path[6:]) if path.startswith("/dist/") else (pages, path[1:] or "index.html")
            target = (root / relative).resolve()
            return (target, "page") if target.is_relative_to(root.resolve()) else None

        def _empty(self, status: int, headers: tuple[tuple[str, str], ...] = ()) -> None:
            self.send_response(status)
            for name, value in headers:
                self.send_header(name, value)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def _serve(self, *, body: bool) -> None:
            url = urlsplit(self.path)
            resolved = self._resolve(unquote(url.path))
            if resolved is None or not resolved[0].is_file():
                self._empty(HTTPStatus.NOT_FOUND)
                return
            path, token = resolved
            stat = path.stat()
            size = stat.st_size
            etag = f'"{stat.st_mtime_ns:x}-{size:x}-{token}"'
            version = parse_qs(url.query).get("v", [None])[0]
            cache = "public, max-age=31536000, immutable" if version == etag else "no-cache"
            headers = [("Accept-Ranges", "bytes"), ("Cache-Control", cache), ("ETag", etag)]
            if self.headers.get("If-None-Match") == etag:
                self.send_response(HTTPStatus.NOT_MODIFIED)
                for name, value in headers:
                    self.send_header(name, value)
                self.end_headers()
                return
            start, end, status = 0, size - 1, HTTPStatus.OK
            wanted = RANGE.fullmatch(self.headers.get("Range", ""))
            if wanted and self.headers.get("If-Range") in (None, etag) and (wanted[1] or wanted[2]):
                if wanted[1]:
                    start = int(wanted[1])
                    end = min(int(wanted[2]), size - 1) if wanted[2] else size - 1
                else:
                    start = max(size - int(wanted[2]), 0)
                if start >= size or end < start:
                    self._empty(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE, (("Content-Range", f"bytes */{size}"),))
                    return
                status = HTTPStatus.PARTIAL_CONTENT
                headers.append(("Content-Range", f"bytes {start}-{end}/{size}"))
            self.send_response(status)
            for name, value in headers:
                self.send_header(name, value)
            self.send_header("Content-Type", TYPES.get(path.suffix, "application/octet-stream"))
            self.send_header("Content-Length", str(end - start + 1))
            self.end_headers()
            if not body:
                return
            rest = end - start + 1
            try:
                with path.open("rb") as file:
                    file.seek(start)
                    while rest > 0 and (chunk := file.read(min(CHUNK, rest))):
                        self.wfile.write(chunk)
                        rest -= len(chunk)
            except (BrokenPipeError, ConnectionResetError):
                # ブラウザが途中で受信を止めた
                self.close_connection = True

        def _control(self, *, run: bool) -> None:
            """計測用のコピーへの書き込みを始めるか止め、書き換えた回数を返却する。"""
            if writer is None:
                self._empty(HTTPStatus.NOT_FOUND)
                return
            if run:
                writer.start()
            count = 0 if run else writer.stop()
            body = json.dumps({"count": count}).encode()
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            self._serve(body=True)

        def do_HEAD(self) -> None:
            self._serve(body=False)

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            if self.path not in ("/results", "/writer") or not 0 < length <= MAX_BODY:
                self.close_connection = True
                self._empty(HTTPStatus.BAD_REQUEST)
                return
            try:
                record = json.loads(self.rfile.read(length))
            except ValueError:
                self._empty(HTTPStatus.BAD_REQUEST)
                return
            if self.path == "/writer":
                self._control(run=isinstance(record, dict) and record.get("run") is True)
                return
            with results.open("a", encoding="utf-8") as file:
                file.write(json.dumps(record, ensure_ascii=False) + "\n")
            self._empty(HTTPStatus.NO_CONTENT)

    return Handler


class QuietServer(ThreadingHTTPServer):
    def handle_error(self, request: object, client_address: object) -> None:
        """ブラウザが動画の受信を途中で止めた接続の例外は記録しない。"""
        if not isinstance(sys.exception(), ConnectionError):
            super().handle_error(request, client_address)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--media", type=Path, required=True)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--workspace", type=Path, help="書き込む計測用のコピー（元のワークスペースは指定できない）")
    args = parser.parse_args()
    writer = None if args.workspace is None else Writer(args.workspace)
    here = Path(__file__).resolve().parent
    handler = build_handler(here.parent / "画面", here.parents[3] / "dist", args.media, args.results, writer)
    QuietServer(("127.0.0.1", args.port), handler).serve_forever()


if __name__ == "__main__":
    main()
