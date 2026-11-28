import datetime as dt
import json

import pytest

from ai_shorts import meta, share_page
from ai_shorts.config import Project
from ai_shorts.errors import AiShortsError
from ai_shorts.story import Story


def make_story(root, state, story_id, **extra):
    d = root / "stories" / state
    d.mkdir(parents=True, exist_ok=True)
    data = {"id": story_id, "title": "題", "hook": "ただの卵→100個？", "body": "本文。", "tags": ["料理"],
            "approved": True, **extra}
    path = d / f"{story_id}.json"
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return path


def test_collect_reads_work_files(tmp_path):
    root = tmp_path / "cooking"
    work = root / "work" / "20261128-002"
    work.mkdir(parents=True)
    (work / "timing.json").write_text(json.dumps({"voice": "tsukuyomi", "engine": "coeiroink", "style_id": 0,
                                                  "credit": "COEIROINK:つくよみちゃん", "speed": 1.0,
                                                  "duration": 44.8, "sentences": []}), encoding="utf-8")
    (work / "render.json").write_text(json.dumps({"duration": 44.847}), encoding="utf-8")
    (work / "visual.json").write_text(json.dumps({"kind": "3d"}), encoding="utf-8")
    (root / "scenes").mkdir()
    (root / "scenes" / "20261128-002.js").write_text("export {}", encoding="utf-8")
    project = Project(root=root, config={"bgm": {"path": "../../assets/bgm/a/cafe.wav"}})
    story = Story(id="20261128-002", title="題", hook="h", body="本文。", visual="3d", pattern="だんだん大きく",
                  ending="サルが食べていた")
    when = dt.datetime(2026, 11, 28, 21, 2, tzinfo=dt.timezone(dt.timedelta(hours=9)))
    made = meta.collect(project, story, lufs=-14.04, now=when)
    assert made["created_at"] == "2026-11-28T21:02:00+09:00"
    assert made["duration"] == 44.85
    assert made["voice"] == {"voice": "tsukuyomi", "engine": "coeiroink", "style_id": 0,
                             "credit": "COEIROINK:つくよみちゃん", "speed": 1.0}
    assert made["visual"] == "3d" and made["scene"]["file"] == "scenes/20261128-002.js"
    assert made["pattern"] == "だんだん大きく" and made["ending"] == "サルが食べていた"
    assert made["cta"] == "なし"   # 高評価誘導はまだ入れていない
    assert made["bgm"] == {"key": "(既定)", "file": "cafe.wav"}
    assert made["lufs"] == -14.0


def test_write_made_keeps_stats(tmp_path):
    path = make_story(tmp_path, "approved", "20261128-002", meta={"stats": [{"date": "2026-12-05", "views": 10}]})
    meta.write_made(path, {"duration": 40})
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data["meta"] == {"stats": [{"date": "2026-12-05", "views": 10}], "made": {"duration": 40}}


def test_add_stats_replaces_same_date_and_counts_days(tmp_path):
    path = make_story(tmp_path, "posted", "20261121-004")
    meta.add_stats(path, {"date": "2026-11-28", "views": "120", "likes": 3}, "2026-11-21")
    row = meta.add_stats(path, {"date": "2026-11-28", "views": 150, "avg_view_pct": "71.5", "note": "a"}, "2026-11-21")
    assert row == {"date": "2026-11-28", "views": 150, "avg_view_pct": 71.5, "note": "a", "days": 7}
    assert json.loads(path.read_text(encoding="utf-8"))["meta"]["stats"] == [row]


def test_add_stats_rejects_bad_input(tmp_path):
    path = make_story(tmp_path, "posted", "20261121-004")
    with pytest.raises(AiShortsError):
        meta.add_stats(path, {"date": "11/28", "views": 1})
    with pytest.raises(AiShortsError):
        meta.add_stats(path, {"date": "2026-11-28", "views": "たくさん"})
    with pytest.raises(AiShortsError):
        meta.add_stats(path, {"date": "2026-11-28"})


def test_page_build_embeds_items_and_copies_videos(tmp_path, monkeypatch):
    root = tmp_path / "cooking"
    (root / "upload").mkdir(parents=True)
    (root / "upload" / "20261128-002.mp4").write_bytes(b"x" * 10)
    make_story(root, "approved", "20261128-002", meta={"made": {"duration": 44.8}})
    make_story(root, "posted", "20261121-004", title="<b>前の</b>",
               history=[{"date": "2026-11-21", "event": "posted", "platform": "youtube", "url": "https://y/1"}])
    project = Project(root=root, config={"share": {"label": "へんてこ食堂"}})
    item = {"id": "20261128-002", "title": "題", "description": "説明", "tags": ["料理"], "publish_at": "2026-11-29（日）18:00"}
    monkeypatch.setattr(share_page.share, "build_items", lambda p, now: [dict(item)])
    out = tmp_path / "out"
    (out / "v" / "cooking").mkdir(parents=True)
    (out / "v" / "cooking" / "old.mp4").write_bytes(b"old")
    manifest = share_page.build([project], out)
    assert manifest["videos"] == {"v/cooking/20261128-002.mp4": str(out / "v" / "cooking" / "20261128-002.mp4")}
    assert not (out / "v" / "cooking" / "old.mp4").exists()
    html = (out / "index.html").read_text(encoding="utf-8")
    assert "/*DATA*/" not in html and "<b>前の</b>" not in html   # データの < は < になる
    raw = html.split('id="data">', 1)[1].split("</script>", 1)[0]
    data = json.loads(raw)
    ch = data["channels"][0]
    assert ch["name"] == "へんてこ食堂" and ch["pending"][0]["made"] == {"duration": 44.8}
    assert ch["pending"][0]["publish_date"] == "2026-11-29"
    assert ch["posted"][0]["url"] == "https://y/1" and ch["posted"][0]["date"] == "2026-11-21"


def test_page_build_refuses_too_large_video(tmp_path, monkeypatch):
    root = tmp_path / "cooking"
    (root / "upload").mkdir(parents=True)
    with open(root / "upload" / "a.mp4", "wb") as f:
        f.truncate(share_page.MAX_FILE_BYTES + 1)
    monkeypatch.setattr(share_page.share, "build_items", lambda p, now: [{"id": "a", "publish_at": ""}])
    with pytest.raises(AiShortsError, match="15 MB"):
        share_page.build([Project(root=root, config={})], tmp_path / "out")


def test_page_apply_records_marks_and_stats(tmp_path, monkeypatch):
    root = tmp_path / "cooking"
    (root / "upload").mkdir(parents=True)
    (root / "upload" / "20261128-002.mp4").write_bytes(b"x")
    make_story(root, "posted", "20261121-004",
               history=[{"date": "2026-11-21", "event": "posted", "platform": "youtube"}])
    project = Project(root=root, config={})
    recorded = []

    def fake_apply(p, remote):
        for sid, info in remote.items():
            recorded.append((sid, info["mark"]))
            (p.root / "upload" / f"{sid}.mp4").unlink()
        return []
    monkeypatch.setattr(share_page.share, "apply_marks", fake_apply)
    payload = {
        "marks": [{"ch": "cooking", "id": "20261128-002", "action": "posted", "date": "2026-11-29", "url": "", "at": "t"},
                  {"ch": "shortshort", "id": "x", "action": "posted"}],
        "stats": [{"ch": "cooking", "id": "20261121-004", "date": "2026-11-28", "views": 99, "at": "t"},
                  {"ch": "cooking", "id": "20261128-002", "date": "2026-11-28", "views": 1}],
    }
    result = share_page.apply({"cooking": project}, payload)
    assert recorded == [("20261128-002", {"action": "posted", "date": "2026-11-29"})]
    assert result["done"] == {"marks": ["cooking__20261128-002"], "stats": ["cooking__20261121-004__2026-11-28"]}
    assert len(result["pending"]) == 2   # 渡していないチャンネル・まだ投稿していない物語の数字
    stats = json.loads((root / "stories" / "posted" / "20261121-004.json").read_text(encoding="utf-8"))["meta"]["stats"]
    assert stats == [{"date": "2026-11-28", "views": 99, "days": 7}]
