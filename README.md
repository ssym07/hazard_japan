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
[P2P地震情報 WS / Wolfx WS / 気象庁 JSON・XML / RSS / YouTube Data API]
                         │
                         ▼
        Cloudflare Workers + Durable Objects (apps/worker)
          - ソース別アダプタで共通イベント型に正規化
          - 続報の集約（eventKey）・重複排除・直近履歴の保持
          - APIキーの秘匿、RSS 等の CORS 回避
                         │  WebSocket / REST
                         ▼
        Cloudflare Pages (apps/web)
          React + Vite + MapLibre GL + PWA
                         │
                  Cloudflare Access（自分のみログイン可）
```

## 技術スタック

| 領域 | 採用 |
|---|---|
| 言語 | TypeScript |
| パッケージ管理 | pnpm workspaces（モノレポ） |
| フロントエンド | React, Vite, MapLibre GL JS, Tailwind CSS, PWA |
| バックエンド | Cloudflare Workers, Durable Objects |
| ホスティング・認証 | Cloudflare Pages, Cloudflare Access |

## ディレクトリ構成（予定）

```
hazard_japan/
├── apps/
│   ├── web/                    # フロントエンド（Cloudflare Pages）
│   │   ├── public/             # PWA manifest, アイコン
│   │   └── src/
│   │       ├── components/     # 速報バナー, 地震一覧, ティッカー, カメラパネル等
│   │       ├── map/            # MapLibre 初期化・レイヤー定義（震度, 津波, キキクル, ハザード）
│   │       ├── stores/         # イベントストア（eventKey 単位で続報を集約）
│   │       ├── hooks/          # useEventStream, useWakeLock など
│   │       └── styles/
│   └── worker/                 # バックエンド（Cloudflare Workers）
│       └── src/
│           ├── ingest/         # ソース別アダプタ（p2p, wolfx, jma-bosai, jma-xml, rss, youtube）
│           ├── hub/            # Durable Object: 上流 WS の常時受信・配信・履歴保持
│           └── routes/         # /ws, /api/events, /api/news, /api/cameras
├── packages/
│   └── shared/                 # web と worker で共有するコード
│       └── src/
│           ├── types.ts        # 共通イベント型（HazardEvent）
│           ├── intensity.ts    # 震度の変換・配色
│           └── severity.ts     # 重要度（0〜4）の判定
├── data/
│   ├── cameras.json            # ライブカメラ台帳（位置・地域コード・YouTube ID）
│   ├── geo/                    # 軽量化済み GeoJSON（都道府県, 地震細分区域, 津波予報区）
│   └── stations/               # 震度観測点マスタ
├── scripts/                    # GIS データの変換・軽量化など
├── docs/                       # 設計メモ（イベント型, データソース, 画面設計）
├── package.json
└── pnpm-workspace.yaml
```

## データソース

| 用途 | ソース | 備考 |
|---|---|---|
| 地震・津波・緊急地震速報（警報） | [P2P地震情報 API](https://www.p2pquake.net/develop/json_api_v2/) | 無料・WebSocket。メイン |
| 緊急地震速報（予報） | [Wolfx API](https://wolfx.jp/) | 無料・非公式 |
| 地震・津波・土砂・キキクル | [気象庁](https://www.jma.go.jp/) 防災情報 XML / bosai JSON | バックアップ・土砂情報。bosai JSON は非公式で仕様変更の可能性あり |
| 背景地図 | [OpenFreeMap](https://openfreemap.org/)（Dark スタイルを明るめに調整） | ラベルは日本語表記に置換 |
| ハザードマップ | [重ねるハザードマップ](https://disaportal.gsi.go.jp/hazardmap/copyright/opendata.html) | 津波浸水想定・土砂災害警戒区域 |
| 行政区域・予報区 | [国土数値情報](https://nlftp.mlit.go.jp/ksj/), [気象庁 予報区等GISデータ](https://www.data.jma.go.jp/developer/gis.html) | |
| ニュース | NHK / Yahoo!ニュース / Google News の RSS | 見出しとリンクのみ表示。Yahoo! は個人利用限定のため公開時に除外 |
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
  - URL でも指定できる: `?replay=nankai`（南海トラフ）/ `miyagi` / `tokyo` / `ibaraki-forecast`、`?demo`（静止デモ）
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
| `packages/shared/src/data/tjma2001.json` | JMA2001 走時表（P 波・S 波の到達円の計算用） | `scripts/build-traveltime.py`（気象庁 走時表から） |

### MVP の構成

現状は中継サーバーを使わず、ブラウザから各ソース（P2P地震情報・Wolfx・NHK RSS）へ直接接続している。いずれも CORS が許可されている。`apps/worker` はフェーズ 5 で追加する。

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
