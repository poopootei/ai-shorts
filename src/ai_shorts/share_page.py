"""タブレットへの受け渡しを claude.ai の Artifact（自分だけが見られるページ）で行う（D-040）。

MiniPC の share（share.py）の代わり。ページを公開・更新できるのは Claude Code のセッションの Artifact の道具だけなので、
ここでは「公開するファイルを作る」と「ページに送られた印・数字を記録に入れる」だけを行い、間は Claude がつなぐ。

    build：upload/ の投稿待ち（動画・タイトル・説明文・メタデータ）と stories/posted/ の数字から、
           out/index.html と out/v/<ch>/<id>.mp4 を作る。out/files.json は公開する動画の一覧。
    apply：ページの db（marks・stats）を読んだ JSON を、posted / reject-video と meta.stats の記録にする。
           記録できた db の文書の名前を返す（Claude が db から消す）。

ページの db：
    marks/<ch>__<id>          {"ch", "id", "action": "posted"|"rejected", "date", "url", "reason", "idea", "remake", "at"}
    stats/<ch>__<id>__<date>  {"ch", "id", "date", "views", "likes", ..., "note", "at"}
"""

from __future__ import annotations

import datetime as dt
import json
import shutil
from pathlib import Path

from . import library, meta, share
from .config import Project
from .errors import AiShortsError

TEMPLATE = Path(__file__).resolve().parents[2] / "share_app" / "page.html"
MAX_FILE_BYTES = 15_000_000   # Artifact の道具で公開できる 1 ファイルの上限（15MB）
POSTED_LIMIT = 30             # 数字を入れる欄を出す、投稿済みの数（新しいものから）


def _story(project: Project, story_id: str) -> dict:
    try:
        _, path = library.find_story(project, story_id)
        return json.loads(path.read_text(encoding="utf-8"))
    except (AiShortsError, OSError, json.JSONDecodeError):
        return {}


def _posted(project: Project) -> list[dict]:
    out = []
    for path in (project.root / "stories" / "posted").glob("*.json"):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        posts = [h for h in data.get("history", []) if h.get("event") == "posted"]
        url = next((h.get("url") for h in posts if h.get("url")), "")
        out.append({"id": data.get("id", path.stem), "title": data.get("title", ""), "date": meta.posted_date(data),
                    "url": url, "made": data.get("meta", {}).get("made", {}),
                    "stats": data.get("meta", {}).get("stats", [])})
    out.sort(key=lambda p: (p["date"], p["id"]), reverse=True)
    return out[:POSTED_LIMIT]


def build(projects: list[Project], out: Path, now: dt.datetime | None = None) -> dict:
    """公開するファイルを out/ に作る。戻り値は {"page": index.html, "videos": {公開のパス: ファイル}}。"""
    when = now or dt.datetime.now(dt.timezone.utc)
    channels, videos = [], {}
    for project in projects:
        ch = share.channel_of(project)
        pending = []
        for it in share.build_items(project, when):
            src = project.root / "upload" / f"{it['id']}.mp4"
            size = src.stat().st_size
            if size > MAX_FILE_BYTES:
                raise AiShortsError(f"{ch}/{it['id']}.mp4 が {size / 1e6:.1f} MB で、ページに載せられる 15 MB を超えています"
                                    "（画質を少し下げて書き出し直す）。")
            dst = out / "v" / ch / f"{it['id']}.mp4"
            if not dst.exists() or dst.stat().st_size != size or dst.stat().st_mtime < src.stat().st_mtime:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
            videos[f"v/{ch}/{it['id']}.mp4"] = str(dst)
            made = _story(project, it["id"]).get("meta", {}).get("made", {})
            pending.append({**it, "publish_date": it["publish_at"][:10], "size_mb": round(size / 1e6, 1), "made": made})
        channels.append({"id": ch, "name": str(project.get("share.label", ch)), "pending": pending,
                         "posted": _posted(project)})
    # 前に作って、もう投稿待ちでない動画は消す（公開のときに files で null にする）
    for old in (out / "v").glob("*/*.mp4") if (out / "v").exists() else []:
        if f"v/{old.parent.name}/{old.name}" not in videos:
            old.unlink()
    data = {"built_at": when.astimezone().replace(microsecond=0).isoformat(),
            "max_seconds": float(projects[0].get("render.max_video_seconds", 59)) if projects else 59,
            "stat_fields": meta.STAT_FIELDS, "channels": channels}
    payload = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    html = TEMPLATE.read_text(encoding="utf-8").replace("/*DATA*/", payload, 1)
    out.mkdir(parents=True, exist_ok=True)
    page = out / "index.html"
    page.write_text(html, encoding="utf-8", newline="\n")
    manifest = {"page": str(page), "videos": videos}
    (out / "files.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest


def apply(projects: dict[str, Project], payload: dict) -> dict:
    """ページの db の中身を記録にする。

    payload = {"marks": [文書の中身, ...], "stats": [...]}（どれも "ch" と "id" を持つ）。
    戻り値 = {"done": {"marks": [文書の名前], "stats": [...]}, "pending": [要対応の説明], "logs": [記録したこと]}
    """
    done: dict[str, list[str]] = {"marks": [], "stats": []}
    pending: list[str] = []
    logs: list[str] = []
    for m in payload.get("marks", []):
        ch, story_id = m.get("ch", ""), m.get("id", "")
        name = f"{ch}__{story_id}"
        project = projects.get(ch)
        if not project:
            pending.append(f"{name}: チャンネル {ch!r} を -c で渡していません")
            continue
        upload_file = project.root / "upload" / f"{story_id}.mp4"
        if not upload_file.exists():
            done["marks"].append(name)   # もう記録済み（手で記録した、など）
            continue
        mark = {k: m.get(k) for k in ("action", "date", "url", "reason", "idea", "remake") if m.get(k) not in (None, "")}
        pending += share.apply_marks(project, {story_id: {"mark": mark}})
        if not upload_file.exists():
            done["marks"].append(name)
            logs.append(f"{ch}/{story_id}: {'投稿した' if mark.get('action') == 'posted' else 'ボツ'}を記録した")
    for s in payload.get("stats", []):
        ch, story_id = s.get("ch", ""), s.get("id", "")
        name = f"{ch}__{story_id}__{s.get('date', '')}"
        project = projects.get(ch)
        if not project:
            pending.append(f"{name}: チャンネル {ch!r} を -c で渡していません")
            continue
        try:
            state, path = library.find_story(project, story_id)
            if state != "posted":
                raise AiShortsError(f"stories/{state}/ にあります（数字は投稿したものだけ）")
            data = json.loads(path.read_text(encoding="utf-8"))
            row = meta.add_stats(path, s, meta.posted_date(data))
        except AiShortsError as e:
            pending.append(f"{name}: 数字を記録できませんでした: {e}")
            continue
        done["stats"].append(name)
        logs.append(f"{ch}/{story_id}: {row['date']} の数字を記録した")
    return {"done": done, "pending": pending, "logs": logs}
