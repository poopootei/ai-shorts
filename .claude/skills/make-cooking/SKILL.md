---
name: make-cooking
description: 料理のチャンネル（cooking）の 3D ショートを作る全体の流れ（型とオチを決める → 物語 → 声 → three.js の舞台 → 下見 → 書き出し → QA → 動画CHECK）。「料理の動画を作って」「〇〇を料理して」「架空の料理」「料理の3D」「温泉卵みたいなのをもう1本」など、cooking チャンネルの動画を新しく作る・作り直す依頼では、必ず最初にこのスキルを使う。shortshort の朗読は make-shorts、動画CHECK・投稿は review-and-post。
---

# 料理の 3D ショートを作る

チャンネルの方針は `channels/cooking/channel.md`（調べた結果・型の試作・ユーザーの反応）と docs/decisions.md の D-036・D-037。
3D の舞台の書き方の詳細は docs/runbook.md 3-3b。Python は `.venv\Scripts\python`（以下 `py`）。チャンネルは必ず `-c cooking`。

## 置き場所（完成物まで）

```
channels/cooking/
  channel.md            チャンネルの情報・方針・調べた結果・ユーザーの反応（git）
  config.yaml           設定（git に入れない。例は config.example.yaml）
  stories/{draft,approved,posted,rejected}/{id}.json   物語と経緯 history（git）
  scenes/{id}.js        3D の舞台。物語と同じ id（git）
  work/{id}/            中間ファイル：voice.wav・timing.json・subs.ass・three/（下見）・video_three.mp4・video.mp4（git に入れない）
  ready/{id}.mp4・.txt  QA に合格し、動画CHECK 待ち（.txt は説明文）
  upload/{id}.mp4・.txt 動画CHECK に合格し、投稿待ち
  posted/{id}.mp4・.txt 投稿した原本（消さない）
  rejected/{id}-{n}.mp4 ボツにした動画
  secrets/              YouTube の認証（git に入れない）
scripts/three/kit/      舞台の共通の部品（core・kitchen・people・room）。2本以上で使う形は、ここに移す
```

## 1. 型とオチを決める（いちばん大事）

書く前に、次を1行ずつ決めてから進める。ユーザーの反応は channel.md の「型の試作」。

- **始まりと終わりが一言で分かる題（必須）**：hook を「ただの〇〇→△△？」の形にし、最初の 2 秒に出す。
- **最後にひとひねり（必須）**。オチは、その動画で作った料理そのものを使う（○ 100個の温泉卵が「1個たりない」→ となりの湯でサルが食べていた）。
- **数秒ごとに「でも〜」**：困る → 本物の理由で直す、を 3〜5 回（59 秒以下に収める）。直し方には本物の名前と理屈を入れる（卵白のたんぱく質の膜、65度、塩で練るとくっつく）。
- **3D でしか見せられない画**を1つ以上：断面（切った鍋と卵）、拡大（水の粒・泡の膜）、ありえない場所（町の空）。
- **だんだん大きく**（0秒博士の型）：数・大きさを1段ごとに大きくし、最初と比べて極端なところで終える（1個 → 10個 → 100個、ちぎった雲 → 家ほどの入道雲 → 空の雲ぜんぶ）。大きくなるところは**カメラを止めて**撮る（カメラも引くと、大きさが変わって見えない）。
- **やってはいけないこと**（ボツの理由）：
  - オチに、ひと目で分からない・場所に合わない動物を出す（カピバラ → サルに替えて OK になった）。
  - 何かが「ただ出てくるだけ」のオチ（ネコ）。見せ場を何本も重ねて、線がつながらない（マンガ肉：大きくする・年輪・あと99口）。
  - 最後の文のあとに絵が止まる（無音の間に見える）。最後の 2.5 秒（`tts.post_silence`）も、何かが動いているようにする。
- 実在と架空：実在の料理は手順・温度・加熱を正しく（鶏肉・卵は「中まで火を通す」）。架空の材料を使うときは物語 JSON の `description` に「※〇〇は架空の材料です」と書く（説明文の hook の次に出る）。
- `py -m ai_shorts -c cooking ideas` でボツの理由と改善案を読み、同じ理由のものを避ける。

## 2. 物語を書いて承認する

- write-stories スキルの手順で、`stories/draft/{YYYYMMDD-NNN}.json` に書く（id は全フォルダで重ならないように）。決まりは config の `story.*`：本文 150〜260 字、段落 4〜8（1段落 = 1場面）、1文 40 字以内、hook 15 字以内（画面では 7 字で折り返す。「→」の後で切れる）。
- 項目：`"visual": "3d"`、`"voice": "tsukuyomi"`（いまは全部この声）、`tags`、`notes`（型・オチ・見せ方のメモ）、必要なら `description`。
- `pattern`（型）・`ending`（オチ）・`cta`（高評価誘導。まだ入れていないので空）を1行ずつ書く。QA が `meta.made` に写し、投稿後の数字と見比べる（D-040）。`image_prompts` は段落の数だけ（3D では使わない）。
- `py scripts/check_story.py -c cooking <id> --readings` で読みを確かめる（「その間」→「そのあいだ」、「中は」→「なかは」、「焼いて固めたら」→「こんがり焼いたら」のように書き換えた）。`py scripts/approve_story.py -c cooking <id>` で承認（物語CHECK はしない。D-018）。

## 3. 声・字幕

- エンジンを確かめる：`py scripts/tts_status.py -c cooking`。
- `py -m ai_shorts -c cooking all --id <id>`：3D の物語は tts → subs → render で止まる（qa の前）。
- 文の時刻を見る：`work/<id>/timing.json` の `sentences`（`start`・`end`・`paragraph`）。舞台の段取りは `S(i).start` で書き、数字の秒を直接書かない（読み直すと時刻が変わる）。

## 4. 舞台 `scenes/<id>.js` を書く

- 手本：`scenes/20261128-002.js`（温泉卵：切った鍋、卵の断面、温度と数の札、炊飯器、外の温泉、サル）、`scenes/20261128-003.js`（雲のパンケーキ：拡大の画、町と空）。似た舞台なら写して直す。
- 形：`export async function build({ renderer, timing, W, H })` が `{ scene, camera, update(t), render }` を返す。`update(t)` は時刻 t の姿をそのまま作る（前のコマに頼らない）。
- 部品（`import ... from './kit/core.js'` などで読む）：
  - `core.js`：`setupStage`（料理は既定の Neutral のまま）、`shots(camera, [[t, 位置0, 注視0, 位置1, 注視1], ...])`（カットとゆっくり動く）、`tag(文字, 大きさ, { bg, fg })`（札。先に `loadFont('NotoSansJP-Black.otf')`）、`pop(t, 出る, 消える)`、`arc`、`steam`、`sparkles`、`textPlane`、`mat` / `glossy`、`place`（InstancedMesh）、`rng`・`seg`・`easeInOut` など。
  - `kitchen.js`：`kitchen`（台と壁）、`board`・`knife`・`pan`・`stove`（`flame(t, 強さ)`）・`plate`・`bowl`・`pieces`・`grains`・`stream`、`egg`（断面の見える卵。`open(k)`・`cook(白身, 黄身)`）・`eggProfile`。
  - `people.js`：人形（`person('young_man', 名前, { height: 17 })`。料理の舞台は 1 = 10cm なので身長 17）。`stand`・`expr`・`blinks`・`talk`・`turn`。`room.js`：`chair`・`table`。
- 大きさと画角：1 = 約 10cm。縦長の画面は横が狭く、写る横幅は「カメラまでの距離 × 0.3」くらい（鍋 1 つなら距離 12、手元の寄りなら 4〜7）。札は写る幅に収まる大きさにする（はみ出したら文字を短く）。
- 台所の外（温泉・町・拡大の画）は、台所から離れた所（x = 40〜200）に作る。地面や空の板が台所（x が ±20 の中）にかからないように。遠くまで写すときは `camera.far` を上げて `updateProjectionMatrix()`。
- つまずいたところ：
  - `seg(t, Infinity, Infinity)` は NaN になり、物が消える。使わない段取りは `1e9` にする。
  - `LatheGeometry` は点の順で面の向きが決まる。逆だと上から見て裏になり、台とちらつく（kit の `plate` で直した）。
  - ちらつき（2026-11-29）：2つの面を同じ高さ・同じ位置に置かない（台の上の箱は、底の板の厚さだけ上げて置く。箱の底と水の底も少しずらす）。少し浮かせて重ねる面（瓶のラベル・断面の板）は、runner.js の対数の深度バッファで遠くの場面でもちらつかない。速く回る物は 30fps でチカチカするので、1 コマ 6° くらいまで（`rotation.y = t * 3`）。書き出したら、となりのコマで明るさが上がってすぐ下がる画素を数え、多い所のコマを並べて見る。
  - 顔や目は、頭の球より前に出す（中に埋まると見えない）。動物はひと目で分かる特徴を大きく（サル：赤い顔をまわりの毛が囲む）。
  - 人形が物を持つと、物の向きが読みにくい。最後の見せ場は、人形に持たせずに置いた物で作るほうが確か。
  - コメントを行の途中に足すと、後ろの `)` まで消える（構文エラー）。

## 5. 下見 → 書き出し → QA

1. 下見：`py scripts/render_three.py -c cooking <id> --stills 1,5,9,...`（数秒）→ `py scripts/contact_sheet.py -c cooking <id>` で1枚に並べ、Read で見る。見るところ：題（hook）が読めるか、札がはみ出していないか、物が写っているか、何の物か分かるか、オチが絵だけで分かるか。
2. 全編：`py scripts/render_three.py -c cooking <id>`（約 1 分）→ `py scripts/contact_sheet.py -c cooking <id> --video`（オチだけなら `--from 30 --n 8`）で流れを見る。
3. 字幕だけ直したとき（`subs` をやり直した）は `--compose-only`。
4. `py scripts/render_three.py -c cooking <id> --adopt` → `py -m ai_shorts -c cooking qa --id <id>` → `ready/<id>.mp4`。
5. `ready/<id>.mp4` を SendUserFile で渡し、動画CHECK を頼む（review-and-post スキル）。Claude は OK にしない。

## 6. 動画CHECK のあと・投稿

- OK・ボツ・投稿は review-and-post スキル。ボツは、ユーザーの言葉から理由と改善案を残し、channel.md の「型の試作」にも反応を書き足す（次の型選びに使う）。
- タブレットへの受け渡し：claude.ai の受け渡しのページの「へんてこ食堂」タブ（review-and-post スキル。D-040）。
- YouTube への `upload` は、cooking の YouTube チャンネルを作り、`secrets/` に認証を置き、`youtube-login` してから（runbook 3-6）。チャンネル名が決まったら channel.md の基本情報を埋める。
