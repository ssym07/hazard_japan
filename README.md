# 防災モニター

日本地図を中心に、地震・津波・緊急地震速報・土砂災害の情報と、各地のライブカメラ・ニュース速報を 1 画面に集約して常時表示するダッシュボード。

> **ステータス:** 設計段階（未実装）
> **利用範囲:** 当面は個人利用のみ（将来的な公開を見据えて設計）

> [!WARNING]
> 本システムは状況把握用のダッシュボードであり、公式の警報・避難情報ではありません。身の安全に関わる判断は、気象庁・自治体の発表、スマートフォンの緊急速報などを優先してください。

## 主な機能（予定）

- **日本地図**: 震源・各地の震度、津波予報区、土砂災害の危険度（キキクル）、ハザードマップを重ねて表示
- **速報バナー**: 震度 5 弱以上・津波警報・緊急地震速報（警報）などで画面上部に強調表示
- **情報ブロック**: 地震一覧／津波情報／土砂災害情報を地図の周囲に表示
- **気象警報・河川**: 地震（震度のベタ塗り）と見分けがつくよう、気象の情報は黄色系（大雪だけローズ系）の斜線・破線の縁取り・災害アイコンで表す（段階は黄色の濃さ・斜線の密度・アイコンのレベル番号）。警報以上の区域に斜線を付け、氾濫の情報（指定河川洪水予報）が出た河川は川筋を太い線で描いて、川の中ほどに氾濫アイコンと河川名・情報名を表示する。区域には、出ている種類の災害アイコン（いまは河川の氾濫・波浪・土砂災害・大雪・大雨。同じ段階なら土砂災害を優先）を置く（警報以上の区域のみ。注意報は地図に出さず、右の列の一覧で件数を示す）。アイコンは `apps/web/src/map/hazardIcons.ts` の SVG（オリジナル）
- **ライブカメラ**: 地域ごとの YouTube ライブを表示し、発生地点に近いカメラへ自動切替
- **ニュースティッカー**: 災害関連ニュースの見出しを画面下部に流す
- **常時表示**: PC・スマホの両方で HTTPS 経由で閲覧可能。PWA 対応、スリープ防止、自動再接続

## 画面イメージ

```
┌──────────────────────────────────────────────────────┐
│ ⚠ 速報バナー（重大情報のときのみ）                            │
├────────────┬───────────────────────────┬─────────────┤
│ 地震一覧    │                           │ ライブカメラ  │
│ 津波情報    │        日本地図            │ （自動切替）   │
│ 土砂警戒    │                           │             │
├────────────┴───────────────────────────┴─────────────┤
│ ニュースティッカー                                          │
└──────────────────────────────────────────────────────┘
```

スマホでは地図を上に置き、情報はボトムシートで表示する。

## アーキテクチャ

```
ブラウザ（apps/web: React + Vite + MapLibre GL）
  ├─ 直接接続（CORS 許可済み）
  │    P2P地震情報 WS / Wolfx WS / 気象庁 bosai JSON / EarthScope / ニュース RSS / 地図タイル / YouTube 埋め込み
  │
  └─ 同一オリジンの中継 ──▶ Cloudflare Worker（apps/worker）
                              ├─ /rss/<key>      CORS 非対応のニュース RSS（数分キャッシュ）
                              ├─ /api/yt-live    チャンネルで配信中の YouTube 動画 ID（5分キャッシュ）
                              └─ それ以外        apps/web のビルド結果（静的アセット）を配信

        Cloudflare Access（自分のみログイン可）で Worker 全体を保護
```

中継の定義（RSS の取得先・YouTube の解決処理）は `packages/shared/src/feeds.ts` にあり、開発時は Vite の開発サーバー、本番は Worker が同じものを使う。

## 技術スタック

| 領域 | 採用 |
|---|---|
| 言語 | TypeScript |
| パッケージ管理 | pnpm workspaces（モノレポ） |
| フロントエンド | React, Vite, MapLibre GL JS, Tailwind CSS, PWA |
| バックエンド | Cloudflare Workers（Static Assets + 中継） |
| ホスティング・認証 | Cloudflare Workers, Cloudflare Access |

## ディレクトリ構成

```
hazard_japan/
├── apps/
│   ├── web/                      # フロントエンド（React + Vite）
│   │   ├── public/
│   │   │   ├── geo/              # 地震情報／細分区域ポリゴン（生成物）
│   │   │   └── sounds/           # アラート音（生成物）
│   │   ├── vite.config.ts        # 開発サーバーの中継（/rss, /api/yt-live）
│   │   └── src/
│   │       ├── components/       # パネル類（地震・緊急地震速報・津波・カメラ・波形・アラート等）
│   │       ├── map/              # MapLibre の地図とレイヤー（震源・塗り分け・P/S 波の円）
│   │       ├── hooks/            # データ取得（WebSocket・RSS・波形・地域別震度）など
│   │       ├── stores/           # イベントストア（eventKey 単位で続報を集約）
│   │       ├── replay.ts         # 緊急地震速報の訓練リプレイ
│   │       └── sound.ts          # アラート音の再生
│   └── worker/                   # Cloudflare Worker（静的アセット配信と中継）
│       ├── src/index.ts
│       └── wrangler.jsonc
├── packages/
│   └── shared/                   # web と worker で共有するコード
│       └── src/
│           ├── types.ts          # 共通イベント型（HazardEvent）
│           ├── adapters/         # P2P地震情報・Wolfx・気象庁 bosai の変換
│           ├── feeds.ts          # 中継の定義（RSS の取得先・YouTube の解決）
│           ├── miniseed.ts       # 地震波形（miniSEED / Steim）のデコーダ
│           ├── traveltime.ts     # P/S 波の到達範囲（JMA2001 走時表）
│           └── data/             # 走時表（生成物）
├── data/
│   ├── cameras.json              # ライブカメラ台帳
│   ├── seismic-stations.json     # 波形を表示する観測点
│   └── eew-scenarios.json        # 訓練リプレイのシナリオ
└── scripts/                      # 生成物の作成スクリプト（地域ポリゴン・走時表・アラート音）
```

## データソース

| 用途 | ソース | 備考 |
|---|---|---|
| 地震・津波・緊急地震速報（警報） | [P2P地震情報 API](https://www.p2pquake.net/develop/json_api_v2/) | 無料・WebSocket。メイン |
| 緊急地震速報（予報） | [Wolfx API](https://wolfx.jp/) | 無料・非公式 |
| 地震・津波・土砂・キキクル | [気象庁](https://www.jma.go.jp/) 防災情報 XML / bosai JSON | バックアップ・土砂情報。bosai JSON は非公式で仕様変更の可能性あり |
| 気象警報・注意報、指定河川洪水予報 | 気象庁 bosai JSON（`warning/data/r8/map.json`・`flood/data/r8/flood_xml.json`） | 2026年5月末からの新しい防災気象情報（レベル付きの警報）に対応した r8 系。旧 `warning/data/warning/` は更新が止まっている。1 分ごとに更新時刻を確認し、変わったときだけ全国分（約 1MB）を取り直す |
| 雨雲レーダー | 気象庁 bosai「雨雲の動き」（高解像度降水ナウキャスト）と「今後の雨」（降水短時間予報）のタイル | 地図下部の「雨雲」ボタンで表示を切り替える（状態は次回も保持、URL に `?radar` でも ON）。過去 12〜3 時間前は解析雨量（30 分ごと・1 時間雨量）、3 時間前〜1 時間先は雨雲の動き（5 分ごと・降水強度）、1〜12 時間先は今後の雨（1 時間ごと・1 時間雨量）をつないで、再生・スライダーで送れる。時刻の一覧を 2.5 分ごとに取り直す。タイルは偶数ズーム（4・6・8・10）にしか雨雲がないため、偶数ズームごとにソースを分けて縮尺で切り替える。雨雲の表示中はズーム 3 未満に縮小できない。非公式の内部 API |
| 河川の線 | [国土数値情報 河川データ](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-W05.html) | 指定河川洪水予報の対象河川だけを抜き出して使う。気象庁の河川コード（12 桁）の先頭 10 桁が国土数値情報の河川コードと一致する |
| 背景地図 | [OpenFreeMap](https://openfreemap.org/)（Dark スタイルを明るめに調整） | ラベルは日本語表記に置換 |
| ハザードマップ | [重ねるハザードマップ](https://disaportal.gsi.go.jp/hazardmap/copyright/opendata.html) | 津波浸水想定・土砂災害警戒区域 |
| 行政区域・予報区 | [国土数値情報](https://nlftp.mlit.go.jp/ksj/), [気象庁 予報区等GISデータ](https://www.data.jma.go.jp/developer/gis.html) | |
| ニュース | Yahoo!ニュース / TBS NEWS DIG / 日テレNEWS / ライブドアニュース / Google News の RSS | 見出しとリンクのみ表示。過去48時間以内に限り、購読が必要な媒体（NHK・全国紙・地方紙）は除外。Yahoo! は個人利用限定のため公開時に除外 |
| ライブカメラ | YouTube Live（IFrame 埋め込み） | 埋め込み可否を `videos.list` で確認 |

将来的に、緊急地震速報の安定性が必要になった場合は [DM-D.S.S](https://dmdata.jp/)（有料）への切替を想定している。

### 出典表示

画面上に以下を表示する。

- 「気象庁の情報を基に作成」（加工している場合はその旨も記載）
- 「OpenFreeMap / OpenMapTiles / OpenStreetMap」「重ねるハザードマップ」の出典
- その他、各ソースの規約で求められる表記

公開する場合は、各ソースの利用規約を改めて確認する。強震モニタ（防災科研）の画像は再配布が禁止されているため使用しない。

## ロードマップ

1. 地図・地震一覧・震度の色分け（過去データで再生テスト）
2. 津波予報区の色分け・速報バナー・発報時の画面切替
3. ライブカメラ台帳と自動切替
4. キキクル・ハザードタイル・ニュースティッカー
5. Workers による中継・冗長化・緊急地震速報

## 開発

### 必要なもの

- Node.js 20.19 以上
- pnpm 10（`npm install -g pnpm`）

### 起動

```bash
pnpm install
pnpm dev
```

http://localhost:5173 を開く。同じ LAN 内のスマホからは、ターミナルに表示される `Network:` の URL で確認できる。

- 画面右上の「訓練」メニューから、緊急地震速報の訓練リプレイ（架空シナリオを実際の時間間隔で再生）と静止デモを実行できる
  - URL でも指定できる: `?replay=nankai`（南海トラフ）/ `miyagi` / `tokyo` / `ibaraki-forecast`、`?demo`（静止デモ）、`?demo=rain`（大雨のデモ: 球磨川の氾濫特別警報・土砂災害特別警報など）、`?demo=snow`（大雪のデモ: 2018年2月の北陸の大雪を参考）、`?demo=heavy-snow`（大雪特別警報のデモ: 2014年2月の関東甲信の大雪を参考にした架空の設定。実際には特別警報は出ていない）。気象のデモは `apps/web/src/demo.ts`
  - シナリオは `data/eew-scenarios.json`。各報は Wolfx の電文形式に組み立てて本番と同じ変換処理に通す
- `pnpm typecheck` で型チェック

### アラート

- 地震情報の最大震度、または緊急地震速報の予想震度（上限）が **震度5弱以上** のとき、画面中央にアラートを出し、震度ごとに異なる音を鳴らす（5弱 / 5強 / 6弱 / 6強 / 7）
- 同じ地震は続報で震度が上がったときだけ再度鳴らす。発生から10分を過ぎた地震では鳴らさない
- ブラウザの自動再生制限のため、起動後に一度画面をクリックするまで音は出ない（ヘッダーの「音を有効にする」が点滅する）
- 「訓練」メニューで各震度の音を試し聞きできる
- 音源はすべて合成したオリジナル（`scripts/synth-alert-sounds.py`、説明: `apps/web/public/sounds/CREDITS.md`）。緊急地震速報らしい切迫感を出しつつ、実際の放送のチャイムとは異なる音にしている

### 生成データ

| ファイル | 内容 | 生成方法 |
|---|---|---|
| `apps/web/public/geo/eew-areas.json` | 地震情報／細分区域のポリゴン（緊急地震速報の予想震度の塗り分け用） | `scripts/build-eew-areas.sh`（気象庁 予報区等GISデータから） |
| `apps/web/public/geo/tsunami-areas.json` | 津波予報区の海岸線（津波警報・注意報の描画用） | `scripts/build-tsunami-areas.sh`（気象庁 予報区等GISデータから） |
| `apps/web/public/geo/warning-areas.json` | 市町村等（気象警報等）のポリゴン（気象警報の塗り分け用） | `scripts/build-warning-areas.sh`（気象庁 予報区等GISデータ「市町村等（気象警報等）」から） |
| `apps/web/public/geo/rivers.json` | 指定河川洪水予報の対象河川の線（氾濫の情報が出た河川の描画用） | `scripts/build-rivers.sh`（気象庁の河川一覧と国土数値情報 河川データから。47 都道府県分、約 300MB をダウンロードする） |
| `packages/shared/src/data/tjma2001.json` | JMA2001 走時表（P 波・S 波の到達円の計算用） | `scripts/build-traveltime.py`（気象庁 走時表から） |

### Cloudflare へのデプロイ

画面（静的アセット）と中継処理を、1 つの Cloudflare Worker として公開する（Workers の Static Assets 機能）。

```bash
# 初回のみ: Cloudflare アカウントにログイン（ブラウザが開く）
pnpm --filter @hazard/worker exec wrangler login

# 本番と同じ構成をローカルで確認（http://127.0.0.1:8787）
pnpm preview:worker

# デプロイ（apps/web をビルドしてから wrangler deploy）
pnpm release
```

`pnpm deploy` は pnpm 組み込みのコマンドと名前が重なるため使わない。`wrangler deploy` を直接実行するとビルドされず古い画面が公開されるので、必ず `pnpm release`（または `pnpm --filter @hazard/worker run deploy`）を使う。

公開 URL は `https://hazard-japan.<アカウントのサブドメイン>.workers.dev`。設定は `apps/worker/wrangler.jsonc`。

#### 自分だけが見られるようにする（Cloudflare Access）

個人利用のため、公開後すぐに Access で保護する。

1. Cloudflare ダッシュボード → Workers & Pages → `hazard-japan` → Settings → Domains & Routes
2. `workers.dev` の行で Cloudflare Access を有効にする（Access のアプリケーションが自動で作られる）
3. Zero Trust → Access → Applications で作成されたアプリのポリシーを開き、Include に自分のメールアドレスだけを指定する
4. 同じ画面で Preview URLs を使わない場合は無効にしておく（プレビュー URL も保護対象にするため）

ログイン方法は、既定のワンタイム PIN（メールに届くコード）で十分。

#### 注意

- ニュース RSS（特に Yahoo!ニュース）は個人利用の範囲で使っている。一般公開する場合は `packages/shared/src/feeds.ts` から外すこと
- `/api/yt-live` は YouTube のページを取得して動画 ID を読み取る非公式な方法。YouTube 側の変更で動かなくなる可能性がある
- 無料プランの上限（1 日 10 万リクエスト）に対し、個人利用ではおおむね数千リクエスト程度の見込み

### ライブカメラの追加

`data/cameras.json` に YouTube ライブを登録する。`videoId`（特定の配信）か `channelId`（そのチャンネルで配信中のライブ）のどちらかを指定する。発表中の緊急地震速報や大きな地震の震源に近いカメラへ、自動で切り替わる。

```json
[
  {
    "id": "shizuoka-1",
    "name": "静岡駅前",
    "pref": "静岡県",
    "lat": 34.97,
    "lng": 138.39,
    "youtube": { "videoId": "XXXXXXXXXXX" }
  }
]
```

配信者が埋め込みを禁止している場合は再生できない。

#### 配信が止まっていないかの確認

```bash
pnpm check:cameras        # 全カメラを確認して、止まっているものを一覧にする（30 秒ほど）
pnpm check:cameras --fix=id1,id2  # 指定したカメラだけ、差し替え候補の videoId に書き換える
pnpm check:cameras --fix  # 差し替え候補があるカメラをすべて書き換える
```

続けて何度も実行すると YouTube にアクセスを制限される（google.com/sorry に飛ばされる）。そのときは誤った判定を出さないよう途中で打ち切り、終了コード 2 で終わるので、しばらく時間をおいてから実行し直す。

1 つのチャンネルが複数の場所のライブを配信していると、差し替え候補が別の場所のカメラになることがある（例: 小樽港 → 同じ配信者の大垣市）。差し替え候補にはタイトルが出るので、場所が合っているかを確かめてから `--fix=id,...` で反映する。

配信のやり直しで動画 ID が変わったカメラは、`channelId` があれば `--fix` で直せる。「配信していない」「削除・非公開」と出たものは、一時的な停止でなければ `cameras.json` から外すか、別のカメラを探す。
