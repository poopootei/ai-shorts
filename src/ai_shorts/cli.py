"""python -m ai_shorts --channel <name> <stage> --id <story_id>

チャンネルは channels/{name}/（shortshort / nihongo など）。--channel はコマンドの前でも後でもよい。

動画を作る工程（tts / subs / render / qa / all）と、状態の管理
（status / ideas / approve-video / reject-video / posted / reject-story / revive-story）、
YouTube への予約投稿（upload / youtube-login）、タブレットへの受け渡し（share）、
動画のメタデータと投稿後の数字（meta / stats。D-040）。
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from typing import Callable

from . import library, meta, qa, render, subs, tts, upload
from .config import Project, channel_names, load_project
from .errors import AiShortsError
from .story import is_3d_story, list_approved

# 実行順。images（ComfyUI）はまだないので、work/{id}/img_*.png は scripts/ で用意する
STAGES: dict[str, Callable[[Project, str], None]] = {
    "tts": tts.run,
    "subs": subs.run,
    "render": render.run,
    "qa": qa.run,
}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="ai_shorts", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    channel_help = f"チャンネル（{' / '.join(channel_names())}）。channels/{{name}}/ で作業する"
    parser.add_argument("-c", "--channel", help=channel_help)
    sub = parser.add_subparsers(dest="stage", required=True)
    for name in STAGES:
        p = sub.add_parser(name, help=f"{name} 工程を実行する")
        p.add_argument("--id", required=True, help="物語の id")
    p = sub.add_parser("all", help="実装済みの工程を順に実行する")
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--id", help="物語の id")
    g.add_argument("--approved", action="store_true",
                   help="承認済みでまだ動画がない物語をまとめて処理する（ready/ や upload/ にあるものは飛ばす）")

    sub.add_parser("status", help="物語と動画の状態の一覧")
    sub.add_parser("ideas", help="これまでのボツの理由と改善案")

    p = sub.add_parser("approve-video",
                       help="動画CHECK合格：ready/ → upload/。youtube.auto_upload が true なら続けて予約投稿する")
    p.add_argument("ids", nargs="+")
    p.add_argument("--note", default="", help="ユーザーのコメント")
    p.add_argument("--no-upload", action="store_true", help="youtube.auto_upload が true でも予約投稿しない")

    p = sub.add_parser("reject-video", help="動画CHECKでボツ：ready/ → rejected/")
    p.add_argument("id")
    p.add_argument("--reason", required=True, help="ボツの理由")
    p.add_argument("--idea", required=True, help="改善案（次にどうするか）")
    m = p.add_mutually_exclusive_group(required=True)
    m.add_argument("--remake", action="store_true", help="物語は残して動画を作り直す")
    m.add_argument("--drop", action="store_true", help="物語ごとボツにする")

    p = sub.add_parser("posted", help="投稿したことを記録する：upload/ → posted/")
    p.add_argument("id")
    p.add_argument("--platform", default="youtube", help="投稿先（youtube / instagram など）")
    p.add_argument("--url", default="", help="動画の URL")
    p.add_argument("--date", default="", help="投稿日（予約投稿なら公開日）YYYY-MM-DD。省略すると今日")

    p = sub.add_parser("upload", help="投稿待ち（upload/）を YouTube に予約投稿し、posted で記録する")
    p.add_argument("ids", nargs="*", help="物語の id（公開はこの順に 1 日 1 本）")
    p.add_argument("--all", action="store_true", help="upload/ にあるものをすべて（id の順）")
    p.add_argument("--start", default="", help="最初の公開日 YYYY-MM-DD。省略すると、これまでの公開日の翌日")
    p.add_argument("--dry-run", action="store_true", help="公開の予定を表示するだけで、投稿しない")

    sub.add_parser("youtube-login", help="YouTube にログインする（初回・ログインが切れたとき）")

    p = sub.add_parser("share", help="投稿待ち（upload/）を MiniPC に送り、タブレットで保存・コピーできるようにする")
    p.add_argument("--install", action="store_true", help="MiniPC にサーバーを置いて起動し直す（初回・server.py を変えたとき）")

    p = sub.add_parser("meta", help="動画のメタデータ（物語 JSON の meta.made）を work/ から作り直す・見る（D-040）")
    p.add_argument("ids", nargs="+", help="物語の id")
    p.add_argument("--show", action="store_true", help="書かずに、いまの meta を見せるだけ")

    p = sub.add_parser("stats", help="投稿したあとの数字を記録する（物語 JSON の meta.stats。D-040）")
    p.add_argument("id")
    p.add_argument("--date", default="", help="数字を見た日 YYYY-MM-DD。省略すると今日")
    for k, label in meta.STAT_FIELDS.items():
        p.add_argument(f"--{k.replace('_', '-')}", dest=k, default=None, help=label.replace("%", "%%"))
    p.add_argument("--note", default="", help="メモ")

    p = sub.add_parser("reject-story", help="物語をボツにする：stories/draft → stories/rejected")
    p.add_argument("id")
    p.add_argument("--reason", required=True, help="ボツの理由")
    p.add_argument("--idea", required=True, help="改善案（次にどう書くか）")

    p = sub.add_parser("revive-story", help="ボツの物語を直すために stories/draft/ へ戻す")
    p.add_argument("id")
    p.add_argument("--note", default="", help="戻す理由")
    for p in sub.choices.values():  # サブコマンドの後ろに書いてもよい
        p.add_argument("-c", "--channel", default=argparse.SUPPRESS, help=channel_help)
    return parser


def run_stages(project: Project, story_id: str) -> None:
    """工程を順に。3D の物語（visual: 3d）は qa の前で止める：3D の舞台を書き出して採用してから qa。"""
    three_d = is_3d_story(project, story_id)
    for name, stage in STAGES.items():
        if three_d and name == "qa":
            print(f"[3d] {story_id} は 3D の物語です。qa の前に、舞台 scenes/{story_id}.js を書き、"
                  f"scripts/render_three.py -c <ch> {story_id}（下見は --stills）→ --adopt で採用してから qa を実行してください。")
            return
        stage(project, story_id)


def run_all(project: Project, args: argparse.Namespace) -> int:
    if not args.approved:
        run_stages(project, args.id)
        return 0
    ids = []
    for story_id in list_approved(project):
        made = [d for d in ("ready", "upload") if (project.root / d / f"{story_id}.mp4").exists()]
        if made:
            print(f"スキップ（{story_id}）: {made[0]}/ に動画があります。作り直すなら --id で。")
        else:
            ids.append(story_id)
    failed: list[str] = []
    for story_id in ids:
        try:
            run_stages(project, story_id)
        except AiShortsError as e:
            print(f"エラー（{story_id}）: {e}", file=sys.stderr)
            failed.append(story_id)
    if failed:
        print(f"失敗: {', '.join(failed)}", file=sys.stderr)
        return 1
    return 0


def print_status(project: Project) -> None:
    rows = library.status(project)
    if not rows:
        print("物語がありません。")
        return
    order = ["下書き", "動画づくり待ち", "QA NG", "動画CHECK待ち", "投稿待ち", "投稿済み"]
    rows.sort(key=lambda r: (order.index(r.state) if r.state in order else len(order), r.id))
    current = None
    for r in rows:
        if r.state != current:
            current = r.state
            print(f"\n■ {current}")
        print(f"  {r.id}  {r.title}" + (f"  — {r.detail}" if r.detail else ""))


def print_ideas(project: Project) -> None:
    items = library.rejections(project)
    if not items:
        print("ボツの記録はまだありません。")
        return
    for stage in ("物語", "動画"):
        group = [r for r in items if r.stage == stage]
        if not group:
            continue
        print(f"\n■ {stage}のボツ（{len(group)} 件）")
        for r in group:
            print(f"- {r.date} {r.id}「{r.title}」" + (f"  {r.file}" if r.file else ""))
            print(f"    理由: {r.reason}")
            print(f"    改善案: {r.idea}")


def approve_videos(project: Project, ids: list[str], note: str, *, auto_upload: bool | None = None,
                   uploader: upload.Uploader | None = None) -> int:
    """動画CHECK合格を記録し、youtube.auto_upload が true なら続けて予約投稿する（D-042）。"""
    for story_id in ids:
        library.approve_video(project, story_id, note)
        print(f"動画CHECK合格 → upload/{story_id}.mp4（投稿待ち）")
    if auto_upload is None:
        auto_upload = bool(project.get("youtube.auto_upload", False))
    if not auto_upload:
        return 0
    try:
        upload.run(project, ids, uploader=uploader)
    except AiShortsError as e:
        # 動画CHECK の記録は残っている。上げられなかったものは upload/ にある
        print(f"エラー: 予約投稿できませんでした: {e}", file=sys.stderr)
        left = [i for i in ids if (project.root / "upload" / f"{i}.mp4").exists()]
        if left:
            print(f"動画CHECK合格は記録済みです。直したら `upload {' '.join(left)}` で上げてください。",
                  file=sys.stderr)
        return 1
    return 0


def run_upload(project: Project, args: argparse.Namespace) -> None:
    if args.all == bool(args.ids):
        raise AiShortsError("id を並べるか、--all を付けてください（どちらか一方）。")
    ids = upload.pending_ids(project) if args.all else args.ids
    try:
        start = dt.date.fromisoformat(args.start) if args.start else None
    except ValueError as e:
        raise AiShortsError(f"--start は YYYY-MM-DD で書いてください（{args.start}）。") from e
    upload.run(project, ids, start=start, dry_run=args.dry_run)


def run_meta(project: Project, args: argparse.Namespace) -> None:
    """QA の前からある動画にも meta.made を書く。作った時刻は work/{id}/video.mp4 の時刻にする。"""
    from .story import Story
    for story_id in args.ids:
        _, path = library.find_story(project, story_id)
        data = json.loads(path.read_text(encoding="utf-8"))
        if args.show:
            print(f"{story_id}: {json.dumps(data.get('meta', {}), ensure_ascii=False, indent=2)}")
            continue
        video = project.root / "work" / story_id / "video.mp4"
        if not video.exists():
            raise AiShortsError(f"{video} がないので、作りの記録を作れません。")
        known = Story.__dataclass_fields__.keys()
        story = Story(**{k: v for k, v in data.items() if k in known})
        lufs = None
        qa_json = project.root / "work" / story_id / "qa.json"
        if qa_json.exists():
            for c in json.loads(qa_json.read_text(encoding="utf-8")).get("checks", []):
                if c.get("name") == "音量":
                    try:
                        lufs = float(c["detail"].split()[0])
                    except (ValueError, IndexError):
                        pass
        when = dt.datetime.fromtimestamp(video.stat().st_mtime).astimezone()
        made = meta.collect(project, story, lufs=lufs, now=when)
        made.pop("code_commit", None)   # 作ったときのコミットは分からない
        made["backfilled"] = dt.date.today().isoformat()
        meta.write_made(path, made)
        print(f"{story_id}: meta.made を書いた（{path.relative_to(project.root).as_posix()}）")


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        project = load_project(channel=args.channel)
        if args.stage in STAGES:
            STAGES[args.stage](project, args.id)
        elif args.stage == "all":
            return run_all(project, args)
        elif args.stage == "status":
            print_status(project)
        elif args.stage == "ideas":
            print_ideas(project)
        elif args.stage == "approve-video":
            return approve_videos(project, args.ids, args.note, auto_upload=False if args.no_upload else None)
        elif args.stage == "reject-video":
            moved = library.reject_video(project, args.id, args.reason, args.idea, remake=args.remake)
            video = next(p for p in moved if p.suffix == ".mp4")
            print(f"ボツ動画 → {video.relative_to(project.root).as_posix()}")
            print("物語は stories/approved/ に残しました（作り直す）。" if args.remake
                  else f"物語も stories/rejected/{args.id}.json に移しました。")
        elif args.stage == "posted":
            moved = library.record_post(project, args.id, args.platform, args.url, args.date)
            print(f"投稿を記録（{args.platform}）" +
                  (f" → posted/{args.id}.mp4" if moved else "（投稿済みの物語に追記）"))
        elif args.stage == "upload":
            run_upload(project, args)
        elif args.stage == "youtube-login":
            from . import youtube
            youtube.login(project, force=True)
            print("YouTube にログインしました。")
        elif args.stage == "share":
            from . import share
            if args.install:
                share.install(project)
            share.sync(project)
        elif args.stage == "meta":
            run_meta(project, args)
        elif args.stage == "stats":
            _, path = library.find_story(project, args.id)
            data = json.loads(path.read_text(encoding="utf-8"))
            entry = {"date": args.date or dt.date.today().isoformat(), "note": args.note,
                     **{k: getattr(args, k) for k in meta.STAT_FIELDS}}
            row = meta.add_stats(path, entry, meta.posted_date(data))
            print(f"数字を記録 → {path.relative_to(project.root).as_posix()}: {json.dumps(row, ensure_ascii=False)}")
        elif args.stage == "reject-story":
            path = library.reject_story(project, args.id, args.reason, args.idea)
            print(f"ボツ → {path.relative_to(project.root).as_posix()}")
        elif args.stage == "revive-story":
            path = library.revive_story(project, args.id, args.note)
            print(f"下書きに戻しました → {path.relative_to(project.root).as_posix()}（直したら検査して承認し直す）")
        return 0
    except AiShortsError as e:
        print(f"エラー: {e}", file=sys.stderr)
        return 1
