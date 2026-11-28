"""タブレットへの受け渡しのページ（claude.ai の Artifact）のファイルを作る・送られた記録を入れる（D-040）。

    py scripts/share_page.py build -c cooking -c shortshort --out <dir>
        <dir>/index.html（ページ）と <dir>/v/<ch>/<id>.mp4（動画）を作り、公開するものを JSON で出す。
        Claude が Artifact の道具で <dir>/index.html を公開する（動画は files で v/<ch>/<id>.mp4 に置く）。
    py scripts/share_page.py apply -c cooking -c shortshort <db.json>
        ページの db を読んだ {"marks": [...], "stats": [...]} を記録にし、db から消してよい文書の名前を JSON で出す。

ページは全チャンネルで 1 つなので、受け渡しに載せるチャンネルを全部 -c で渡す（タブの順になる）。
手順は docs/runbook.md 3-6 と review-and-post スキル。
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from ai_shorts import share_page  # noqa: E402
from ai_shorts.config import load_project  # noqa: E402
from ai_shorts.errors import AiShortsError  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("action", choices=["build", "apply"])
    ap.add_argument("file", nargs="?", help="apply：ページの db を読んだ JSON")
    ap.add_argument("-c", "--channel", action="append", required=True, help="載せるチャンネル（何度でも）")
    ap.add_argument("--out", help="build：ファイルを作るフォルダ（Claude のスクラッチパッドなど）")
    ap.add_argument("--root", action="append", default=[], metavar="CH=DIR",
                    help="そのチャンネルのフォルダを指定する（worktree から、本体にある別チャンネルの upload/ を載せるとき）")
    args = ap.parse_args()
    try:
        roots = {}
        for r in args.root:
            ch, sep, d = r.partition("=")
            if not sep or not d:
                raise AiShortsError(f"--root は チャンネル=フォルダ の形で書いてください: {r}")
            roots[ch] = Path(d)
        projects = [load_project(root=roots[c]) if c in roots else load_project(channel=c) for c in args.channel]
        if args.action == "build":
            if not args.out:
                raise AiShortsError("build には --out が要ります。")
            result = share_page.build(projects, Path(args.out))
        else:
            if not args.file:
                raise AiShortsError("apply には db を読んだ JSON のファイルが要ります。")
            payload = json.loads(Path(args.file).read_text(encoding="utf-8"))
            result = share_page.apply({p.root.name: p for p in projects}, payload)
    except (AiShortsError, OSError, json.JSONDecodeError) as e:
        print(f"エラー: {e}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
