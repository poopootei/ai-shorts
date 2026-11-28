# 料理のチャンネル（試作中）

方針は docs/decisions.md の D-036。料理を作る過程を 3D のアニメーションで見せ、最後に完成させるショート（59秒以下）。実在の料理と、架空の料理の両方を扱う。

## 基本情報

| 項目 | 内容 |
|---|---|
| 名前 | **未決定** |
| 内容 | 1本で1品。材料 → 工程（1段落 = 1工程）→ 完成を、声で説明しながら 3D で見せる |
| 映像 | three.js（試作。`scripts/three/{id}.js`、書き出しは `scripts/render_three.py`）。Blender と比べた結果は D-036 |
| 声 | つくよみちゃん（COEIROINK。説明文に表記が必要） |
| BGM | Olio Salmagundi の cafe_bossa（自作。D-033） |
| 投稿 | まだ。このチャンネル用の YouTube の認証もない |

## 料理 × ショートの現状（2026-11-28 に調査）

ウェブ検索で拾ったもので、すべてを網羅してはいない。数字は調べた時点の各ページの表示。

### 市場
- 料理は YouTube の大きなジャンル。日本の料理系の登録者の上位は、料理研究家リュウジのバズレシピ（571万）、Koh Kentetsu Kitchen（230万）、だれウマ（194万）、Yukari's Kitchen（185万）、デリッシュキッチン（142万）。上位50の登録者の中央値は32万（[TRIAS のランキング](https://influencer.tri-as.co.jp/youtube/cooking.html)、2026年11月、YouTube Data API の公開データ）。どれも人が顔や手を出して実際に作るチャンネルで、ショートと長尺の内訳は載っていない。
- ショートを中心にしているのは、バシャウマ、けんた食堂、音を聞かせる BayashiTV など（[TRIAS](https://influencer.tri-as.co.jp/youtube/cooking.html) ほか）。
- 世界では、2026年上半期に題に「bento box」を含む動画が2億5千万回以上見られた。整った盛り付け・均一な切り方の作り置きが伸びている（[YouTube 公式ブログ](https://blog.youtube/culture-and-trends/youtube-bento-box-meal-prep-trend/)、2026-09-04）。
- 伸びやすい形の指摘：材料が少なく短時間でできるもの、調理の音（ASMR）、意外な材料、すでに話題の企画のショート版、英語の題で海外も取りこむ（[kamui tracker](https://kamuitracker.com/blog/archives/18795)。ただしデータは 2021〜2023 年で古い）。

### 3D の料理動画
- 3D で料理の工程を見せるショートは少ない。見つかったのは、Pixar 風の 3D でレシピを見せる [leascozykitchen](https://alici.ai/formulas/creators/leascozykitchen)、インドの台所の小技を 3D で見せる [PopClub Kitchen 3D](https://www.youtube.com/channel/UCS62LMY-UrD23-FjoJD7wkg) くらい（登録者数・続いているかは未確認）。
- Blender の料理アニメは作品としては人気がある（[目玉焼きのアニメ（80.lv）](https://80.lv/articles/this-stylized-frying-egg-animation-will-definitely-make-you-hungry)、[アニメ調の料理（80.lv）](https://80.lv/articles/anime-style-cooking-animation-created-with-blender)）が、続けて投稿するチャンネルは少ない。
- 日本では、断面の 3D で「〇〇の作り方」を見せる [0秒博士](https://www.youtube.com/@0ssshakase) が、始めて2週間で32本・登録4.4万人（D-027 の参考。料理ではないが「作り方 × 3D」の型）。
- **空いているところ**：3D で「作る過程」を見せる料理のショート。実写のレシピ動画とは見た目で差がつく。

### 架空の料理
- アニメやゲームの料理を実際に作る「再現料理」は1つのジャンル（マンガ飯の再現、原神の料理を作る TikTok など）。ただし再生は動画ごとの差が大きい（例：マンガ飯再現のショートで約9,600回）。
- 3D なら、現実には作れない料理（光るスープ、空に浮く卵など）も作る過程ごと見せられる。実写の再現料理にはできないことなので、差別化になる。

### 気をつけること
- **YouTube の「inauthentic content」**（2025年7月に repetitious content から改名）：同じ型で大量に作った動画は収益化の対象から外れる。AI の声でレシピを読み上げるだけのネットワークが大きくなり（Super Recipes・SuperYummy などが登録100万超）、YouTube はチャンネル全体で判断すると説明している（[Engadget](https://engadget.com/2226445/youtube-explains-ai-slop-policy-why-some-creators-wont-get-paid/)、[NPR](https://www.npr.org/2025/08/28/nx-s1-5493485/ai-slop-videos-youtube-tiktok)）。料理ごとに舞台と動きを作る（数字や単語を差し替えるだけにしない）ことが、人が足すものになる。
- **実在の料理は、手順と安全を正しく**：加熱が要るもの（鶏肉・卵など）の言い方、分量、温度。3D は見た目が簡単に見えるので、実際に作れる手順にする。
- **架空の料理は、架空と分かるように**：題か説明文で「架空のレシピ」と書く。食べられない材料を本物の料理のように見せない。
- 動画は59秒以下（CLAUDE.md の 3）。ショートは3分まで上げられるが、Content ID の申し立てでブロックされるので使わない。

## 次に決めること
- チャンネル名、実在と架空の割合（例：実在の定番料理を柱にし、架空の料理を時々混ぜる）
- 1本の長さ（試作は33秒）と、材料の紹介を入れるか
- three.js と Blender のどちらで作るか（D-036。ユーザーがスマホで見比べて決める）
