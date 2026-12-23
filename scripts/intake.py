#!/usr/bin/env python3
"""Collect one course brief and its files on localhost."""
import argparse
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import secrets
import select
import shutil
import signal
import time
from urllib.parse import urlsplit
import webbrowser

CATEGORIES = (
    "syllabus", "exam", "handouts", "slides", "homework", "quizzes",
    "past-exams", "notes", "other",
)
ROLES = ("", "primary", "class", "guide", "exercises", "solutions", "past", "reference")
MAX_FILE = 512 * 1024**2
MAX_TOTAL = 4 * 1024**3
MAX_BRIEF = 2 * 1024**2
PAGE = Path(__file__).resolve().parents[1] / "assets" / "intake.html"


def serve(project, open_browser, timeout):
    project.mkdir(parents=True, exist_ok=True)
    receipt = project / "intake.json"
    if receipt.exists():
        raise SystemExit(f"已有提交记录，请使用新的收件目录：{receipt}")
    page = PAGE.read_bytes()
    cover = PAGE.with_name("intake-cover.jpg").read_bytes()
    token = secrets.token_urlsafe(24)
    staging = project / (".incoming-" + token)
    staging.mkdir(mode=0o700)
    pending = staging / "intake.json"
    files_dir = project / ("资料-" + token[:8])
    created_dir = False
    uploads = {}
    submitted = False

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def reply(self, code, payload, content_type="application/json"):
            body = payload if isinstance(payload, bytes) else json.dumps(payload, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'")
            self.end_headers()
            self.wfile.write(body)

        def authorized(self):
            return (self.headers.get("Host") == address and
                    self.headers.get("Origin", origin) == origin)

        def do_GET(self):
            route = urlsplit(self.path).path
            if self.authorized() and route == f"/{token}/":
                self.reply(200, page, "text/html; charset=utf-8")
            elif self.authorized() and route == f"/{token}/cover.jpg":
                self.reply(200, cover, "image/jpeg")
            else:
                self.reply(404, {"error": "页面不存在"})

        def do_POST(self):
            nonlocal submitted
            if not self.authorized() or self.path not in (f"/{token}/upload", f"/{token}/submit", f"/{token}/discard"):
                self.reply(404, {"error": "页面不存在"})
                return
            if submitted:
                self.reply(409, {"error": "这份任务已提交"})
                return
            try:
                length = int(self.headers.get("Content-Length", "-1"))
                if self.path.endswith("/upload"):
                    if length == 0:
                        raise ValueError("附件为空，请重新选择有内容的文件")
                    if not 0 <= length <= MAX_FILE or length + sum(uploads.values()) > MAX_TOTAL:
                        raise ValueError("文件超过单个 512 MB 或合计 4 GB 的限制")
                    file_id = secrets.token_hex(12)
                    path = staging / file_id
                    try:
                        with path.open("xb") as output:
                            remaining = length
                            while remaining:
                                chunk = self.rfile.read(min(remaining, 1024**2))
                                if not chunk:
                                    raise ValueError("文件传输中断，请重试")
                                output.write(chunk)
                                remaining -= len(chunk)
                    except (ValueError, OSError):
                        path.unlink(missing_ok=True)
                        raise
                    uploads[file_id] = length
                    result = {"id": file_id}
                else:
                    if not 0 <= length <= MAX_BRIEF:
                        raise ValueError("表单太大")
                    data = json.loads(self.rfile.read(length))
                    if not isinstance(data, dict):
                        raise ValueError("表单格式有误")
                    if self.path.endswith("/discard"):
                        ids = data.get("ids", [])
                        if not isinstance(ids, list):
                            raise ValueError("附件编号格式有误")
                        for file_id in ids:
                            if isinstance(file_id, str) and file_id in uploads:
                                (staging / file_id).unlink(missing_ok=True)
                                del uploads[file_id]
                        result = {"ok": True}
                    else:
                        result = commit(data)
                self.reply(200, result)
            except (ValueError, TypeError, UnicodeError) as error:
                self.reply(400, {"error": str(error)})
            except OSError:
                self.reply(500, {"error": "本机写入失败，请检查空间后重试"})

    def commit(data):
        nonlocal submitted, created_dir
        if receipt.exists():
            raise ValueError("该目录已有其他收件记录，请改用新的收件目录")
        brief = data.get("brief")
        rows = data.get("files")
        if not isinstance(brief, dict) or not isinstance(brief.get("course"), str) or not brief["course"].strip():
            raise ValueError("请填写课程名称")
        if not isinstance(rows, list):
            raise ValueError("附件清单格式有误")
        ids = set()
        manifest = []
        for row in rows:
            if not isinstance(row, dict):
                raise ValueError("附件清单格式有误")
            file_id, category, name = (row.get(key) for key in ("id", "category", "name"))
            note = row.get("note", "")
            role, edition = row.get("role", ""), row.get("edition", "")
            if (not isinstance(file_id, str) or file_id not in uploads or file_id in ids or
                    category not in CATEGORIES or not isinstance(name, str) or not name.strip() or
                    not isinstance(note, str) or role not in ROLES or not isinstance(edition, str)):
                raise ValueError("附件清单有误，请重试")
            ids.add(file_id)
            name = "".join(c for c in name.replace("\\", "/").split("/")[-1] if c.isprintable())
            suffix = Path(name).suffix
            if len(suffix) > 16 or not suffix.removeprefix(".").isalnum():
                suffix = ""
            destination = files_dir / (file_id + suffix)
            manifest.append({"category": category, "name": name, "note": note,
                             "role": role, "edition": edition.strip(),
                             "bytes": uploads[file_id], "path": str(destination.relative_to(project))})
        # Keep staged uploads available until publication succeeds.
        payload = {"version": 1, "submitted_at": datetime.now().astimezone().isoformat(),
                   "brief": brief, "files": manifest}
        pending.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        files_dir.mkdir()
        created_dir = True
        try:
            for source, row in zip(rows, manifest):
                (project / row["path"]).hardlink_to(staging / source["id"])
            # Publish the complete record once, even if two windows chose the same project.
            receipt.hardlink_to(pending)
        except OSError as error:
            shutil.rmtree(files_dir)
            created_dir = False
            if isinstance(error, FileExistsError) and receipt.exists():
                raise ValueError("该目录已有其他收件记录，请改用新的收件目录") from error
            raise
        submitted = True
        print(json.dumps({"receipt": str(receipt), "files": len(manifest)}, ensure_ascii=False), flush=True)
        return {"ok": True, "files": len(manifest)}

    class IntakeServer(HTTPServer):
        def verify_request(self, request, client_address):
            # 浏览器可能先建立一条空连接。只短等首字节，避免阻塞随后真正的页面请求。
            # 已经开始的上传仍沿用 30 秒的单次读写超时。
            try:
                return bool(select.select([request], [], [], 0.5)[0])
            except OSError:
                return False

        def get_request(self):
            connection, client = super().get_request()
            connection.settimeout(30)
            return connection, client

        def handle_error(self, *_args):
            pass

    try:
        with IntakeServer(("127.0.0.1", 0), Handler) as server:
            address = f"127.0.0.1:{server.server_port}"
            origin = f"http://{address}"
            url = f"{origin}/{token}/"
            print(json.dumps({"url": url, "project": str(project), "receipt": str(receipt)}, ensure_ascii=False), flush=True)
            if open_browser:
                webbrowser.open(url)
            server.timeout = 1
            deadline = time.monotonic() + timeout
            while not submitted and time.monotonic() < deadline:
                server.handle_request()
    finally:
        if created_dir and not submitted and not (receipt.exists() and receipt.samefile(pending)):
            shutil.rmtree(files_dir, ignore_errors=True)
        shutil.rmtree(staging, ignore_errors=True)
    return 0 if submitted else 2


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--timeout", type=int, default=7200, help="seconds to wait for submission")
    args = parser.parse_args()
    if args.timeout <= 0:
        parser.error("--timeout must be positive")

    def stop(*_args):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop)
    try:
        raise SystemExit(serve(args.project.expanduser().resolve(), not args.no_browser, args.timeout))
    except KeyboardInterrupt:
        raise SystemExit(130)
