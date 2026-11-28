"""3D の舞台を three.js で書き出し、声・字幕と合わせる（docs/decisions.md D-036・D-037。Blender の render_3d.py の代わり）。

    python scripts/render_three.py -c cooking 20261128-001                    # 全部書き出して合成
    python scripts/render_three.py -c cooking 20261128-001 --stills 3,12,30   # 下見：その秒のコマだけ PNG
    python scripts/render_three.py -c cooking 20261128-001 --compose-only     # コマはそのまま、合成だけやり直す
    python scripts/render_three.py -c cooking 20261128-001 --adopt            # three.js 版を video.mp4 にする（このあと qa）
    python scripts/render_three.py -c shortshort 20261126-001 --scene people_check --stills 1,3   # 別の舞台を、その id の時刻で下見

しくみ：Python が手元だけの小さな HTTP サーバー（127.0.0.1）を立て、入っている Chrome をヘッドレスで開く。
ページ（scripts/three/runner.js）が舞台 channels/<ch>/scenes/{id}.js を読み、t = コマ / fps の時刻で1コマずつ描いて
JPEG をサーバーへ送る。外へは通信しない。three.js は config の three.dir（tools/three）から配る。
舞台は channels/<ch>/scenes/{id}.js。部品は scripts/three/kit/（core / people / room / kitchen）。書き方は docs/runbook.md 3-3b。

入力：work/{id}/timing.json、mix.wav、subs.ass、舞台 channels/<ch>/scenes/{id}.js
出力：work/{id}/three/frames/####.jpg → work/{id}/video_three.mp4（video.mp4 は上書きしない）
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from ai_shorts.config import add_channel_arg, script_root  # noqa: E402

ROOT = script_root()

from ai_shorts.config import load_project  # noqa: E402
from ai_shorts.errors import AiShortsError, ExternalToolError  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from render_3d import compose  # noqa: E402

# 共通の部品（kit/）・runner.js・下見用の舞台（people_check.js）。物語ごとの舞台は channels/<ch>/scenes/{id}.js
SCENES = Path(__file__).resolve().parent / "three"

PAGE = """<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;background:#000;overflow:hidden}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
</head><body><script type="module" src="/scene/runner.js"></script></body></html>"""


class Job:
    def __init__(self, three_dir: Path, work: Path, out: Path, scenes: Path):
        self.three_dir, self.work, self.out, self.scenes = three_dir, work, out, scenes
        self.frames = out / "frames"
        self.done = threading.Event()
        self.result: dict = {}
        self.count = 0
        self.started = time.time()


def handler_for(job: Job):
    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"   # つなぎっぱなしにする（1コマごとに接続し直すと、Windows で接続が足りなくなる）

        def log_message(self, *args):   # アクセスのたびには出さない
            pass

        def _send(self, code: int, body: bytes = b"", ctype: str = "text/plain"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _file(self, base: Path, rel: str):
            p = (base / rel).resolve()
            if base.resolve() not in p.parents or not p.is_file():
                return self._send(404, b"not found")
            ctype = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
            if p.suffix == ".js":
                ctype = "text/javascript"
            self._send(200, p.read_bytes(), ctype)

        def do_GET(self):
            u = urlparse(self.path)
            if u.path == "/run.html":
                return self._send(200, PAGE.encode(), "text/html; charset=utf-8")
            if u.path.startswith("/three/"):
                return self._file(job.three_dir, u.path[len("/three/"):])
            if u.path.startswith("/scene/"):
                rel = u.path[len("/scene/"):]
                # 物語の舞台はチャンネルの scenes/ から。'./kit/...' の import は同じ /scene/ の下なので、共通の部品に届く
                if "/" not in rel and (job.scenes / rel).is_file():
                    return self._file(job.scenes, rel)
                return self._file(SCENES, rel)
            if u.path.startswith("/work/"):
                return self._file(job.work, u.path[len("/work/"):])
            if u.path.startswith("/assets/"):
                return self._file(Path(__file__).resolve().parents[1] / "assets", u.path[len("/assets/"):])
            self._send(404, b"not found")

        def do_POST(self):
            u = urlparse(self.path)
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            if u.path == "/frame":
                q = parse_qs(u.query)
                name = q["name"][0]
                if "/" in name or "\\" in name or ".." in name:
                    return self._send(400, b"bad name")
                d = job.frames if name[0].isdigit() else job.out
                d.mkdir(parents=True, exist_ok=True)
                (d / name).write_bytes(body)
                job.count += 1
                if name[0].isdigit() and job.count % 150 == 0:
                    print(f"[three] {job.count} コマ（{time.time() - job.started:.0f} 秒）", flush=True)
                elif not name[0].isdigit():
                    print(f"[three] still → {d / name}", flush=True)
                return self._send(200, b"ok")
            if u.path == "/log":
                print(f"[three:page] {body.decode('utf-8', 'replace')}", flush=True)
                return self._send(200, b"ok")
            if u.path in ("/done", "/error"):
                job.result = {"ok": u.path == "/done", **json.loads(body or b"{}")}
                job.done.set()
                return self._send(200, b"ok")
            self._send(404, b"not found")

    return H


def run_browser(project, story_id: str, work: Path, out: Path, stills: str, scale: int,
                timeout: float, scene_name: str = "") -> None:
    three_dir = Path(project.get("three.dir"))
    if not (three_dir / "build" / "three.module.js").exists():
        raise ExternalToolError(f"three.js が見つかりません: {three_dir}（config の three.dir を直してください）")
    browser = Path(project.get("three.browser"))
    if not browser.exists():
        raise ExternalToolError(f"ブラウザが見つかりません: {browser}（config の three.browser を直してください）")
    scene_name = scene_name or story_id
    scenes = project.root / "scenes"
    if not (scenes / f"{scene_name}.js").exists() and not (SCENES / f"{scene_name}.js").exists():
        raise AiShortsError(f"舞台のスクリプトがありません: {scenes / f'{scene_name}.js'}")

    job = Job(three_dir, work, out, scenes)
    if not stills and job.frames.exists():
        shutil.rmtree(job.frames)
    class Server(ThreadingHTTPServer):
        request_queue_size = 64

        def handle_error(self, request, client_address):   # ブラウザを閉じたときの切断は気にしない
            if not isinstance(sys.exc_info()[1], ConnectionError):
                super().handle_error(request, client_address)

    server = Server(("127.0.0.1", 0), handler_for(job))
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()

    w = int(project.get("render.width")) * scale // 100
    h = int(project.get("render.height")) * scale // 100
    url = (f"http://127.0.0.1:{port}/run.html?id={scene_name}&fps={project.get('render.fps')}"
           f"&w={w}&h={h}&stills={stills}")
    profile = Path(tempfile.mkdtemp(prefix="three_chrome_"))
    cmd = [str(browser), "--headless=new", "--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist",
           "--enable-unsafe-swiftshader", f"--user-data-dir={profile}", "--no-first-run",
           "--no-default-browser-check", "--disable-extensions", "--disable-background-networking",
           "--disable-component-update", "--disable-sync", "--disable-background-timer-throttling",
           "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
           "--window-size=400,400", url]
    print(f"[three] {browser.name} で {scene_name}.js を描きます（{w}×{h}）", flush=True)
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        if not job.done.wait(timeout):
            raise ExternalToolError(f"{timeout:.0f} 秒たっても書き出しが終わりません（{job.count} コマ）")
    finally:
        proc.kill()
        proc.wait()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)
    if not job.result.get("ok"):
        raise ExternalToolError(f"ページでエラー: {job.result.get('message')}")
    sec = time.time() - job.started
    print(f"[three] 完了: {job.count} 枚、{sec:.1f} 秒（GPU: {job.result.get('gpu', '?')}）", flush=True)
    (out / "render_stats.json").write_text(json.dumps(
        {"frames": job.count, "seconds": round(sec, 1), "scale": scale, "stills": stills,
         "gpu": job.result.get("gpu")}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def adopt(project, work: Path) -> Path:
    src = work / "video_three.mp4"
    if not src.exists():
        raise AiShortsError(f"{src} がありません。先に書き出してください。")
    video, static = work / "video.mp4", work / "video_static.mp4"
    if video.exists() and not static.exists():
        video.replace(static)
    shutil.copy2(src, video)
    # 映像のクレジットは書かない（D-035。three.js は MIT で、動画への表記の義務はない）
    (work / "visual.json").write_text(json.dumps({"kind": "3d"}, indent=2) + "\n", encoding="utf-8")
    print(f"[three] 採用 → {video}（続けて qa を実行してください）")
    return video


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    add_channel_arg(ap)
    ap.add_argument("story_id")
    ap.add_argument("--stills", default="", help="この秒のコマだけ PNG で書き出す（カンマ区切り）")
    ap.add_argument("--scale", type=int, default=100, help="解像度の %%（下見は 50）")
    ap.add_argument("--compose-only", action="store_true", help="描き直さず、合成だけやり直す")
    ap.add_argument("--adopt", action="store_true", help="video_three.mp4 を video.mp4 にする（このあと qa）")
    ap.add_argument("--timeout", type=float, default=1800, help="書き出しを待つ秒数")
    ap.add_argument("--scene", default="", help="舞台を {id}.js 以外にする（下見用。例：people_check。時刻は id の timing.json）")
    a = ap.parse_args()

    project = load_project(ROOT)
    work = project.root / "work" / a.story_id
    if not (work / "timing.json").exists():
        print(f"エラー: {work / 'timing.json'} がありません。先に tts を実行してください。")
        return 1
    out = work / "three"
    try:
        if a.adopt:
            adopt(project, work)
            return 0
        if not a.compose_only:
            run_browser(project, a.story_id, work, out, a.stills, a.scale, a.timeout, a.scene)
        if not a.stills:
            t0 = time.time()
            compose(project, work, out, "video_three.mp4")
            print(f"[three] 合成 {time.time() - t0:.1f} 秒")
    except AiShortsError as e:
        print(f"エラー: {e}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
