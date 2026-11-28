---
name: review-and-post
description: ai-shorts の動画CHECK（ユーザーが見て OK / ボツ）、YouTube への予約投稿（upload）とタブレットへの受け渡し（claude.ai のページ）と投稿の記録・投稿後の数字、ボツ（物語・動画）の理由と改善案の記録、状況の一覧を扱う。「この動画OK」「動画をボツに」「作り直して」「投稿して」「予約して」「タブレットで上げたい」「ページに送って」「受け渡しを同期して」「数字を入れた」「投稿した」「アップした」「URL はこれ」「投稿待ちは？」「いまの状況」「ボツの一覧」「改善案を見せて」「ボツにした話を直したい」など、作ったあとの確認・投稿・ボツの管理では必ずこのスキルを使う。物語を書く・承認するのは write-stories、動画を作るのは make-shorts。
---

# 動画CHECK・投稿・ボツを記録する

`<ch>` はチャンネル名（CLAUDE.md の「チャンネル」）。`stories/`・`work/`・`upload/`・`config.yaml` などのパスは、チャンネルのフォルダ `channels/<ch>/` から見たもの。

流れと根拠は `docs/runbook.md` の 3-5〜3-7。Python は `.venv\Scripts\python`（以下 `py`）。
状態はフォルダで決まり、経緯は物語 JSON の `history` に残る（git 管理）。

```
stories/draft ─検査・承認（Claude）─▶ stories/approved ─作る─▶ ready/ ─動画CHECK─▶ upload/ ─upload（頼まれたら）─▶ posted/ + stories/posted
      │ボツ                                             │ボツ
      ▼                                                 ▼
stories/rejected（理由・改善案）                     rejected/{id}-{n}.mp4（物語は approved に残すか rejected へ）
```

## いまの状況を見る

- `py -m ai_shorts -c <ch> status`：状態ごとの一覧（下書き／動画づくり待ち／QA NG／動画CHECK待ち／投稿待ち／投稿済み／ボツ）。
- 「何をすればいい？」と聞かれたら、これを出して、ユーザーの番（CHECK待ち・投稿待ち）を先に伝える。

## 動画CHECK（ユーザーが判断する）

- `ready/<id>.mp4` を SendUserFile で渡し、スマホで見てもらう。**Claude が自分で OK にしない**（人の選別はここだけ。物語CHECK はしない。D-018・docs/policy.md）。物語は見せていないので、話そのものの良し悪しもここで判断してもらう。
- OK と言われたら：`py -m ai_shorts -c <ch> approve-video <id> [<id> ...] --note "ユーザーのコメント"` → `upload/` に移る。
  - `youtube.auto_upload: true` のチャンネル（shortshort）では、続けて予約投稿まで行う（D-042）。OK が投稿の了承なので、`--dry-run` は挟まない。出力の URL と公開日時を表で伝え、公開日までに Studio で BGM の Content ID を見てもらう（下の「投稿」の 4）。
  - 予約投稿に失敗したら（ログイン切れ・初回の準備がまだ・通信）、合格の記録は残り動画は `upload/` にある。エラーの文面どおりに直して `upload <id>` で上げる。ユーザーがタブレットから上げたいと言えば、受け渡しのページを新しくして URL を伝える（下の「タブレットへの受け渡し」）。
  - ユーザーが「OK だけど投稿は待って」と言ったら `--no-upload`。物語の `"bgm"` が `"none"`（ユーザーが「音楽はあとで」と言った）のときも、BGM なしで公開されないよう `--no-upload` にして、そう伝える（D-044）。
  - auto_upload でないチャンネルでは `upload/` に残る（投稿待ち）。
  - **`upload/` に残ったものがあれば（`--no-upload`・予約投稿の失敗・auto_upload でないチャンネル）、記録のすぐあとに受け渡しのページを新しくして URL を伝える。** 頼まれるのを待たない（ユーザーはタブレットから上げることがある）。これを飛ばして「ページに入っていない」と言われたことがある（2026-11-29）。
- ボツと言われたら、**理由と改善案をユーザーの言葉から聞き取って**記録する（聞いていなければ1回だけ聞く。改善案は Claude が案を出して確かめてもよい）。
  - 作り直す：`py -m ai_shorts -c <ch> reject-video <id> --reason "..." --idea "..." --remake` → 動画は `rejected/<id>-<n>.mp4`、物語は approved に残る。続けて直して（背景・config・本文）作り直す。本文を変えたら全文を見せて確認をもらう。
  - 物語ごとやめる：`... --drop` → 物語も `stories/rejected/` へ。

## 投稿（OK のあとの自動の予約投稿と、「投稿して」と言われたとき）

- 投稿するかどうかはユーザーが決める（CLAUDE.md の決まり 2、D-015・D-042）。auto_upload のチャンネルでは動画CHECK の OK が了承。それ以外（auto_upload でないチャンネル、upload/ に残ったもの）は「投稿して」と言われたときだけ、投稿のたびに下の 1 で確かめる。
- 手順（初回の準備は `docs/runbook.md` 3-6）：
  1. 予定を見せる：`py -m ai_shorts -c <ch> upload --all --dry-run`（一部だけなら id を並べる。公開はその順に 1 日 1 本）。表で「公開日時・id・タイトル」をまとめ、説明文（`upload/<id>.txt`）も見せて、これで上げてよいか聞く。
  2. 了承されたら `--dry-run` を外して同じ引数で実行する。`posted` の記録（URL・公開日）まで済む。
  3. 結果（URL と公開日時）を伝え、YouTube Studio で予約の日時を見てもらう。「注意」が出ていたらそれも伝える。
  4. BGM 入りなら、公開前に Studio で Content ID の申し立て（曲名・申し立て者・対応）を見てもらう（runbook.md 3-6）。API からは読めないので、Claude は手順を伝えるだけ。結果を聞いたら、おかしいもの（申し立てがない、別の曲・別の権利者）は公開前に対応を決める。
- 「ログインが切れています」「パッケージが入っていません」はエラーの文面どおりに。ログインはブラウザで行うので、ユーザーに `youtube-login` を頼む。
- 途中で失敗したら、上がったもの（記録済み）と `upload/` に残ったものを分けて伝える。もう一度 `upload` すれば残りだけ上がる。

## タブレットへの受け渡し（claude.ai の Artifact のページ。D-040）

- ページ：https://claude.ai/artifact/6Hzcs6gN694tWP1rjrX1ST（全チャンネルで1つ。タブでチャンネルを切り替える。自分だけが見られる）。ユーザーはタブレットの claude.ai にログインして開き、動画を保存し、タイトル・説明文をコピーして YouTube アプリで上げる。2026-11-28 にタブレットで保存・コピー・送信が使えると確かめた。
- **ページを新しくする**（動画CHECK の OK のあと・記録のあと・「タブレットで上げたい」「ページに送って」）：
  1. `py scripts/share_page.py build -c cooking -c shortshort --out <スクラッチパッド>/share_page`（受け渡しに載せるチャンネルを全部 `-c` で渡す。タブの順になる）。15MB を超える動画はエラーで止まるので、書き出し直す。
     - worktree で作業しているときは、ほかのチャンネルの `upload/` は本体（`D:\prj\ai-shorts`）にある。`--root cooking=D:\prj\ai-shorts\channels\cooking` のように、チャンネルごとにフォルダを渡す（渡さないと、そのチャンネルの投稿待ちがページから消える）。
  2. Artifact の道具で、出力の `page`（index.html）を公開し直す：`root` は out、`files` は出力の `videos` の公開パス（`v/<ch>/<id>.mp4`）。前に載せて、もう `videos` にない動画は `null` で消す。このセッションでまだ読んでいなければ、先に `action: "read"` で今の版を読み、`url` を渡す（渡さないと別のページができる）。
  3. ページの URL をユーザーに伝える。
- `upload/` の動画が claude.ai に上がる（自分だけが見られる）。YouTube には何も送らないので、投稿の了承は要らない。動画CHECK に通ったもの（`upload/`）だけが対象。
- **送られた記録を入れる**（「受け渡しを同期して」「投稿した」「タブレットで送った」）：
  1. ArtifactData の `list` で `marks` と `stats` を読み、中身を `{"marks": [...], "stats": [...]}` の1つの JSON にする（中身はそのまま。`ch`・`id` を持つ）。
  2. `py scripts/share_page.py apply -c cooking -c shortshort <json>`。印は `posted` / `reject-video` と同じ記録に、数字は物語 JSON の `meta.stats` に入る。
  3. 出力の `done` の文書を ArtifactData の `batch`（delete）で消し、上の手順でページを新しくする。`logs`（記録したこと）をユーザーに伝える。
  4. `pending`（要対応）に対応する：改善案が空のボツは、理由から改善案を出してユーザーに確かめ、`reject-video <id> --reason "..." --idea "..." --remake`（または `--drop`）で記録し、その印を db から消す。
- 数字は手でも入れられる：`py -m ai_shorts -c <ch> stats <id> --views 1200 --likes 30 --avg-view-pct 72.5 [--date YYYY-MM-DD]`。
- 動画ごとの作りの記録（声・作った時刻・型・オチ・高評価誘導など）は物語 JSON の `meta.made`（QA が書く）。見るときは `py -m ai_shorts -c <ch> meta <id> --show`。
- 記録が変わるので、ユーザーに頼まれたらコミットする。
- MiniPC の受け渡し（`py -m ai_shorts -c <ch> share`、8040 の Web アプリ。D-016・D-039）は使わない（D-040）。コードは残してある。

## 投稿の記録（手で上げたとき）

- 「投稿した」「投稿済みです」と言われたら、まず受け渡しのページの記録を入れる（タブレットで「投稿した」が送ってあれば、それで日付・URL つきで記録される）。
- 送っていなかったものは下の `posted` で記録し、ページを新しくして投稿待ちから外す。日付を聞いていなければ今日で記録し、違えば直すと伝える。

- 投稿待ちの動画は `upload/<id>.mp4`、説明欄に貼る文は `upload/<id>.txt`。必要なら txt の中身をそのまま見せる。
- 「投稿した」と言われたら：`py -m ai_shorts -c <ch> posted <id> --platform youtube --url <URL> [--date 公開日]`
  - 予約投稿なら `--date` に公開日。URL がまだなければ省略してよい。あとで分かったら `stories/posted/<id>.json` の history のその行に `"url"` を足す。
  - 別の場所（Instagram など）にも上げたら、もう一度 `posted <id> --platform instagram ...`（記録が足されるだけ）。
- `posted/` の mp4・txt は消さない（投稿したものの原本。git には入らないので、バックアップはユーザーの判断）。

## 物語のボツ

- 動画CHECK で「話がだめ」と言われたら、物語ごとボツ：`reject-video <id> --reason "..." --idea "..." --drop`。
- 書いた物語を動画にする前にやめるとき：`py -m ai_shorts -c <ch> reject-story <id> --reason "..." --idea "..."`（draft か、動画がまだない approved から）。
- ボツの話を直したいと言われたら：`py -m ai_shorts -c <ch> revive-story <id> --note "..."` → draft に戻る。write-stories の手順で直して、検査して承認し直す。

## 改善案を見る・活かす

- `py -m ai_shorts -c <ch> ideas`：これまでのボツの理由と改善案（物語・動画別、日付順）。
- 新しく物語を書く前（write-stories）と動画を作る前（make-shorts）に読み、同じ理由でボツになりそうなものを避ける。
- 同じ理由が 3 回以上たまったら、仕組みで直せないか考える（story-guidelines.md・check_story.py の検査・config の既定値）。直したら decisions.md に書く。

## 書き方のこつ

- 理由は「何がだめだったか」を具体的に（×「微妙」 ○「オチが冒頭で読める」「2枚目の背景が明るすぎて字幕が読みにくい」）。
- 改善案は「次に何をするか」（○「ひねりを2段にする」「背景は夜の写真にする」「subs.outline を 6 に」）。
