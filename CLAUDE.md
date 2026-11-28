# CLAUDE.md

このリポジトリは、複数の YouTube チャンネルの運用全般を扱う。AI で書いた物語を音声合成で読み上げる縦型ショート動画のローカルパイプラインが中心で、チャンネルのマネジメント（説明文・プロフィール・投稿の方針と記録・分析の振り返りなど）もここで扱う。コード・声・辞書・フォント・BGM はチャンネルで共通、物語・動画・設定はチャンネルごと。概要は README.md、方針は docs/ にある。作業前に関係する docs を読むこと。

## チャンネル

チャンネルは `channels/<ch>/` に1つずつ置く（docs/decisions.md D-019、D-026）。

| `<ch>` | チャンネル | 状態 |
|---|---|---|
| `shortshort` | [ショートショートの世界へ](https://www.youtube.com/@ショートショートの世界へ)（約1分の朗読ショートショート） | 運用中 |
| `nihongo` | 物語で学ぶ日本語（海外の日本語学習者向け。レッスン形式） | 試作中（D-022） |
| `aozora` | 青空文庫の紹介（日本向け） | 休止（D-021） |
| `cooking` | へんてこ食堂（料理の「なぜ？」を 3D で見せ、最後に作りすぎる。実在と架空の料理） | 準備中（D-036・D-038） |

- コマンドとスクリプトには、必ず `-c <ch>`（`--channel <ch>`）を付ける。例：`python -m ai_shorts -c shortshort status`、`python scripts/check_story.py -c nihongo <id>`。
- `stories/`・`scenes/`（3D の舞台）・`work/`・`ready/`・`upload/`・`posted/`・`rejected/`・`config.yaml`・`secrets/` は、どれも `channels/<ch>/` の中にある。docs やスキルでこれらのパスを書くときは、チャンネルのフォルダから見たもの。
- どのチャンネルの話か分からないときは、ユーザーに聞く。チャンネルをまたいでファイルを動かさない。
- 共通のもの：`src/`、`scripts/`、`assets/`（フォント・BGM・辞書 `assets/tts/user_dict.yaml`）、`tools/`（音声合成エンジン）。辞書を直すと全チャンネルに効く。

## チャンネル運用

- チャンネルの情報（名前・URL・説明文・クレジットの載せ方・運用の方針）は `channels/<ch>/channel.md` にまとめる。説明文などを変えたら、ここも更新する。
- Claude は案を作り、記録を残すところまで。YouTube Studio での設定の変更は、ユーザーが手で行う。投稿は、ユーザーが動画CHECK で OK と言ったら予約投稿する（下の 2）。
- 声を足したら、チャンネル説明文のクレジットも見直す。
- 新しいチャンネルの案は docs/channel-ideas.md。始めると決めたら `channels/<ch>/` を作り、上の表に足す。

## 絶対に守ること

1. **有料APIを使わない。** LLM、TTS、画像生成はすべてローカルか Claude Code セッション内で済ませる。外部へのHTTP通信が必要な新しい依存を足す前に、ユーザーに確認する。
2. **投稿はユーザーの OK があったときだけ。** ユーザーが動画CHECK で OK と言った動画を `python -m ai_shorts -c <ch> approve-video <id>` で記録すると、`youtube.auto_upload: true` のチャンネルでは続けて予約投稿される（OK が投稿の了承。公開は2日以上先で、そのあいだにユーザーが Studio で BGM の Content ID を見る。D-042）。それ以外のときは、ユーザーが「投稿して」と言ったら `upload` を `--dry-run` で予定を見せて了承を得てから実行する。動画CHECK を通さずに投稿する仕組みや、定期実行で勝手に投稿する仕組みは作らない。YouTube Data API で使う権限は `youtube.upload` だけ（docs/decisions.md D-015）。
3. **動画は59秒以下。** Content ID の申し立てが付いた1分超のショートはブロックされる。QA でここを必ず検査する。
4. **BGM の作曲を Claude がしない。** メロディ・和音・構成はユーザーが決めたもの（MIDI）を使う。Claude が作ってよいのはシンセエンジン（音色、エンベロープ、エフェクト）とレンダリングのコードだけ。生成AI楽曲は TuneCore Japan の Content ID に登録できないため（docs/bgm.md）。
5. **第三者の音源素材を BGM に入れない。** ループ、サンプルパック、SoundFont、効果音素材は使わない。音は numpy で合成して WAV に直接書き出す。
6. **人の確認は動画CHECK で通す。** 物語CHECK はしない（docs/decisions.md D-018）。Claude は物語を書いて `scripts/check_story.py` に通し、`scripts/approve_story.py` で `stories/approved/` に移して動画まで作る。処理するのは `approved: true` で `stories/approved/` にあるものだけ。動画を OK にするのはユーザーだけで、Claude が自分で OK にしない。
7. **画像生成モデルは商用利用できるものだけ。** 新しいモデルを使う前に、ライセンスを docs/decisions.md に記録する。

## コードの方針

- Python 3.11 以上、パッケージは `src/ai_shorts/`。CLI は `python -m ai_shorts -c <ch> <stage>`。
- 工程（tts / images / subs / render / qa）は独立したモジュールにし、入出力は `work/{id}/` 内のファイルだけでつなぐ。どの工程からでも再実行できるようにする。
- 設定値はコードに直接書かず `config.yaml` から読む。
- 外部ツール（COEIROINK・AivisSpeech などの音声合成エンジン、ComfyUI、ffmpeg）を呼ぶ部分は薄いラッパーにまとめ、接続できないときは分かりやすいエラーで止める。
- 生成物（wav、png、mp4）は git にコミットしない。

## 手順書とスキル

作業の手順は [docs/runbook.md](docs/runbook.md) にまとめてある。作業のルートは `D:\prj\ai-shorts`、Python は `.venv\Scripts\python`。
Claude Code では、依頼に合うスキル（`.claude/skills/`）を使って手順どおりに進める。

| 依頼 | スキル |
|---|---|
| 動画を作る・作り直す（全体）。「ショートショートを〇本つくって」「物語を書いて」も、聞き返さずに動画CHECK まで | `make-shorts` |
| 料理のチャンネル（cooking）の 3D 動画を作る・作り直す | `make-cooking` |
| 動画CHECK・投稿（予約投稿）と記録・ボツと改善案・状況の一覧 | `review-and-post` |
| 物語だけ書く（「物語だけ」「動画はまだ」と言われたとき）・直す・承認する | `write-stories` |
| 背景画像を選ぶ・差し替える | `pick-backgrounds` |
| 読み間違い・アクセントを直す | `fix-readings` |
| 声を選ぶ・比べる・足す、エンジンの起動 | `manage-voices` |
| 環境を作る・作り直す・確かめる | `setup-environment` |

- 音声合成エンジンはセッションが終わると止まる。作業の最初に `scripts/tts_status.py` で確かめる。
- ダウンロード（エンジン・声）は大きいので、何を・どこから・何 MB かを伝えて了承を得てから。

## 作業の進め方

- 最初の目標は「1本を最後まで通す」こと。各工程の作り込みより、まず全工程を最小限で通す。
- 見た目や音量の調整は、ユーザーがスマホで確認して判断する。数値の変更は config で行う。
- 方針に関わる判断をしたら docs/decisions.md に追記する。

## 用語

下のパスは `channels/<ch>/` から見たもの。


- **物語 (story)**: 1本分の台本。`channels/<ch>/stories/*/{id}.json`。shortshort では 250〜280字のショートショート、nihongo では1文のレッスン（字数などの決まりは config の `story.*`）
- **work/{id}/**: 1本分の中間ファイル置き場
- **ready/**: QA に合格し、動画CHECK（人）を待つもの
- **upload/**: 動画CHECK に合格し、投稿を待つもの（auto_upload のチャンネルでは OK のあとすぐ予約投稿されるので、ふつうは残らない）
- **posted/**: 投稿済みの原本。物語は `stories/posted/`
- **メタデータ**: 物語 JSON の `meta`。`made` は QA が書く作りの記録（声・作った時刻・型・オチ・高評価誘導など）、`stats` は投稿後の数字（D-040）
- **ボツ**: 物語は `stories/rejected/`、動画は `rejected/{id}-{n}.mp4`。理由と改善案を物語 JSON の `history` に必ず残す
- **流れ**: 物語（Claude が書いて検査）→ 動画 → 動画CHECK（人）→ 投稿（OK で予約投稿。D-042）。状態は `python -m ai_shorts -c <ch> status`、改善案は `python -m ai_shorts -c <ch> ideas`（docs/runbook.md 3）
