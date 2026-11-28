"""コマを1枚に並べて、流れを目で確かめる（3D の舞台の下見と、書き出した動画の見直し）。

    python scripts/contact_sheet.py -c cooking 20261128-002              # 下見の still_*.png → work/{id}/three/sheet.png
    python scripts/contact_sheet.py -c cooking 20261128-002 --video      # 動画から等間隔に 12 コマ → work/{id}/flow.png
    python scripts/contact_sheet.py -c cooking 20261128-002 --video --from 30 --n 8   # 30 秒から後ろだけ（オチの見直し）

--video は work/{id}/video_three.mp4、なければ video.mp4 を使う（字幕も入っている）。並べた画像は Read で見る。
"""
import argparse
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from ai_shorts.config import add_channel_arg, script_root  # noqa: E402

ROOT = script_root()

from ai_shorts.config import load_project  # noqa: E402


def ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)


def stills_sheet(three: Path, cols: int) -> Path:
    files = sorted(three.glob("still_*.png"))
    if not files:
        raise SystemExit(f"エラー: {three} に still_*.png がありません（render_three.py --stills で書き出す）")
    inputs, parts, lay = [], [], []
    for i, f in enumerate(files):
        inputs += ["-i", str(f)]
        parts.append(f"[{i}:v]scale=360:640[v{i}]")
        lay.append(f"{(i % cols) * 360}_{(i // cols) * 640}")
    out = three / "sheet.png"
    if len(files) == 1:
        ffmpeg("-i", str(files[0]), "-vf", "scale=360:640", str(out))
    else:
        fc = ";".join(parts) + ";" + "".join(f"[v{i}]" for i in range(len(files))) + \
            f"xstack=inputs={len(files)}:layout={'|'.join(lay)}:fill=black"
        ffmpeg(*inputs, "-filter_complex", fc, "-frames:v", "1", str(out))
    return out


def video_strip(work: Path, n: int, start: float) -> Path:
    video = next((p for p in (work / "video_three.mp4", work / "video.mp4") if p.exists()), None)
    if not video:
        raise SystemExit(f"エラー: {work} に動画がありません")
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)],
                               capture_output=True, text=True, check=True).stdout.strip())
    span = max(0.1, dur - start)
    out = work / "flow.png"
    ffmpeg("-ss", f"{start}", "-i", str(video), "-vf", f"fps={n}/{span},scale=240:426,tile={n}x1", "-frames:v", "1", str(out))
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    add_channel_arg(ap)
    ap.add_argument("story_id")
    ap.add_argument("--video", action="store_true", help="書き出した動画から等間隔にコマを取る")
    ap.add_argument("--n", type=int, default=12, help="--video で取るコマの数")
    ap.add_argument("--from", dest="start", type=float, default=0.0, help="--video で、この秒から後ろだけ")
    ap.add_argument("--cols", type=int, default=7, help="下見の並べ方（1行の枚数）")
    a = ap.parse_args()
    work = load_project(ROOT).root / "work" / a.story_id
    out = video_strip(work, a.n, a.start) if a.video else stills_sheet(work / "three", a.cols)
    print(out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
