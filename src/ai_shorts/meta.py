"""動画ごとのメタデータ（物語 JSON の "meta"）。あとで数字と見比べて、次の動画を良くするために残す（D-040）。

    "meta": {
      "made":  QA に通ったときの作りの記録（声・長さ・映像・舞台・BGM・型・オチ・高評価誘導など）
      "stats": 投稿したあとの数字 [{"date", "views", "likes", "avg_view_pct", ...}]（タブレットのページか stats で足す）
    }

work/{id}/ は git に入らないので、残したいものはここに写す。作り直して QA をやり直すと "made" は新しくなる
（前の作りの理由は history のボツに残っている）。"stats" はそのまま残す。
"""

from __future__ import annotations

import datetime as dt
import json
import subprocess
from pathlib import Path

from .config import Project
from .errors import AiShortsError
from .story import Story

# 数字の項目。名前 → 画面の名前（タブレットのページと CLI で同じものを使う）
STAT_FIELDS = {
    "views": "再生数",
    "likes": "高評価",
    "comments": "コメント",
    "avg_view_pct": "平均再生率（%）",
    "avg_view_sec": "平均視聴時間（秒）",
    "subs_gained": "登録者の増加",
}


def _git(project: Project, *args: str) -> str:
    try:
        out = subprocess.run(["git", "-C", str(project.root), *args], capture_output=True, timeout=20)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return out.stdout.decode("utf-8", "replace").strip() if out.returncode == 0 else ""


def _read_json(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def collect(project: Project, story: Story, *, lufs: float | None = None,
            now: dt.datetime | None = None) -> dict:
    """work/{id}/ と config と物語から、作りの記録（meta.made）を作る。"""
    from .render import bgm_source   # render は numpy などを読むので、使うときだけ

    work = project.root / "work" / story.id
    timing = _read_json(work / "timing.json") or {}
    rendered = _read_json(work / "render.json") or {}
    visual = _read_json(work / "visual.json")
    images = _read_json(work / "images.json")
    when = (now or dt.datetime.now().astimezone()).replace(microsecond=0)

    made: dict = {
        "created_at": when.isoformat(),
        "duration": round(float(rendered.get("duration") or timing.get("duration") or 0), 2),
        "voice": {k: timing[k] for k in ("voice", "engine", "style_id", "credit", "speed", "intonation_scale")
                  if k in timing},
        "visual": (visual or {}).get("kind") or ("3d" if story.is_3d else "images"),
        "hook": story.hook,
        "tags": list(story.tags),
        "pattern": story.pattern,
        "ending": story.ending,
        "cta": story.cta or "なし",
        "code_commit": _git(project, "rev-parse", "--short", "HEAD"),
    }
    if story.is_3d:
        scene = project.root / "scenes" / f"{story.id}.js"
        made["scene"] = {"file": f"scenes/{story.id}.js",
                         "sha1": _git(project, "hash-object", str(scene)) if scene.exists() else ""}
    elif images:
        made["images"] = {"count": len(images.get("images", [])), "source": images.get("source", "")}
    try:
        track = bgm_source(project, story.bgm)
    except AiShortsError:
        track = None
    made["bgm"] = {"key": story.bgm or "(既定)", "file": Path(track).name} if track else None
    if lufs is not None:
        made["lufs"] = round(lufs, 1)
    return made


def write_made(path: Path, made: dict) -> None:
    """物語 JSON の meta.made を置き換える（stats は残す）。"""
    data = json.loads(path.read_text(encoding="utf-8"))
    data.setdefault("meta", {})["made"] = made
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def clean_stats(entry: dict) -> dict:
    """数字の1行を確かめて整える。date（YYYY-MM-DD）と、STAT_FIELDS の数字のどれかが要る。"""
    date = str(entry.get("date", "")).strip()
    try:
        dt.date.fromisoformat(date)
    except ValueError as e:
        raise AiShortsError(f"数字の日付が読めません: {date!r}（YYYY-MM-DD）") from e
    out: dict = {"date": date}
    for k in STAT_FIELDS:
        v = entry.get(k)
        if v in (None, ""):
            continue
        try:
            n = float(v)
        except (TypeError, ValueError) as e:
            raise AiShortsError(f"{STAT_FIELDS[k]} が数字ではありません: {v!r}") from e
        out[k] = int(n) if n.is_integer() and k != "avg_view_pct" else n
    if len(out) == 1:
        raise AiShortsError(f"{date} の数字が1つもありません。")
    if entry.get("note"):
        out["note"] = str(entry["note"]).strip()
    return out


def add_stats(path: Path, entry: dict, posted_date: str = "") -> dict:
    """meta.stats に1行足す（同じ日付があれば置き換える）。公開日から何日目か（days）も書く。"""
    row = clean_stats(entry)
    if posted_date:
        try:
            row["days"] = (dt.date.fromisoformat(row["date"]) - dt.date.fromisoformat(posted_date)).days
        except ValueError:
            pass
    data = json.loads(path.read_text(encoding="utf-8"))
    stats = data.setdefault("meta", {}).setdefault("stats", [])
    stats[:] = [s for s in stats if s.get("date") != row["date"]] + [row]
    stats.sort(key=lambda s: s["date"])
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return row


def posted_date(data: dict) -> str:
    """物語 JSON の最初の YouTube 投稿の日付（なければ最初の投稿）。"""
    posts = [h for h in data.get("history", []) if h.get("event") == "posted"]
    yt = [h for h in posts if h.get("platform") == "youtube"]
    return (yt or posts or [{}])[0].get("date", "")
