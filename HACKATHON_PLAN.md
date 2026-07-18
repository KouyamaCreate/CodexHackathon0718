# 食のスーパーWEBアプリ — ハッカソン実装計画

最終更新: 2026-07-18  
想定カテゴリ: **Apps for your life**  
仮称: **MeshiNext（メシネクスト）**

## 1. 結論

本日中のデモでは、価値が最も伝わる次の1本の体験を完成させる。

> 食事を撮る → GPT-5.6が料理と量を推定する → ユーザーが簡単に修正する → 栄養を根拠付きで概算する → GPT Image 2でSNS向け写真を作る → 評価を記録する → 好みと不足栄養から「次のメシ」を提案する

単なるカロリー記録アプリではなく、**過去の「うまかった」を次の食事選びに接続する食の記憶アプリ**として見せる。

今日の実装では以下を優先する。

1. 写真から料理・材料・量を認識
2. 候補チップと量スライダーによる簡単な修正
3. カロリー・主要栄養素の根拠付き概算
4. GPT Image 2による写真加工
5. 5段階の「うまさ」評価とアルバム表示設定
6. 好み・不足栄養・時間帯・現在地を使った次の食事提案
7. デモ用サンプルデータと、API障害時にも壊れないデモモード

カレンダー連携、実店舗検索、ソーシャル機能、厳密な健康管理は提出後の拡張とする。

---

## 2. 重要な前提と修正

### Cloudflareのストレージ名

Cloudflareのオブジェクトストレージは「R1」ではなく **R2**。写真の原本と生成画像はR2 Standardに保存する。

### 「Cloudflare無料枠」と「Azure API料金」は別

Cloudflare側は無料プラン内に収まるよう制限する。ただし、Azure OpenAIの推論、画像生成、Web検索はCloudflareとは別料金である。アプリ側に日次・セッション単位の利用上限を設け、想定外のAzure課金を防ぐ。

### Azureのモデル提供状況

- GPT-5.6系として `gpt-5.6-sol`、`gpt-5.6-terra`、`gpt-5.6-luna` がMicrosoft Foundryで案内されている。
- 契約のクォータ階層によって、GPT-5.6のデプロイにクォータ申請が必要になる。
- `gpt-image-2` はAzureでPublic Preview。リージョンとサブスクリプションで利用可能かを、実装開始時の最初のゲートとして確認する。
- Azureでは「モデルID」ではなく、自分で作成した**デプロイ名**をAPIの `model` に指定する構成があるため、デプロイ名は環境変数にする。

最終提出物の中核は必ずGPT-5.6で動かす。UI開発中はモックレスポンスを使ってよいが、別モデルだけで動く状態を最終版にはしない。

---

## 3. プロダクトの狙い

### 課題

既存の食事記録は次の問題を持ちやすい。

- 入力が面倒で継続しない
- カロリーを記録して終わりで、次に何を食べるべきか分からない
- 「健康」と「食べたい気持ち」が分離している
- 食事写真が暗い、散らかっているなどの理由で思い出として残しにくい
- 好きだった食事の記録が、次の店・メニュー選びに活かされない

### 提供価値

MeshiNextは、次の3つを一つのループにする。

1. **理解する** — 写真から食事と栄養を短時間で記録
2. **残したくする** — SNS向け写真と「うまさ」の記憶を作る
3. **次を決める** — 好みと栄養バランスから次のメシを提案

### 差別化

中心となる差別化は「栄養管理」でも「画像加工」でもなく、以下の循環である。

> Food Memory → Taste Profile → Next Meal

提案理由を「好きそうだから」だけにせず、次のように表示する。

> 昨日は脂質が多めでした。辛い麺と鶏料理の評価が高いので、徒歩6分の蒸し鶏フォーがおすすめです。

この説明可能性が、技術デモとプロダクト価値の両方を強くする。

---

## 4. 本日実装するMVP

### Must: デモに必須

| 機能 | MVPでの仕様 | 完了条件 |
|---|---|---|
| 写真入力 | カメラ撮影またはファイル選択 | スマホ・PCの両方で入力できる |
| 食事認識 | GPT-5.6へ画像を送り、料理名、材料、推定量、候補、信頼度を返す | 1枚から1〜5品をJSON形式で取得 |
| 認識修正 | 材料候補チップ、料理名入力、量スライダー | 豚肉→鶏肉、150g→200gなどを2操作以内で変更 |
| 栄養概算 | kcal、たんぱく質、脂質、炭水化物、食塩相当量、食物繊維 | 合計と品目別を表示し、概算ラベルを付ける |
| 根拠表示 | 商品公式情報・公的食品成分・類似食品の順で参照 | 出典リンクと推定確度を表示 |
| 写真加工 | 自然、しっかりの2段階から選び、GPT Image 2で編集 | Before/Afterを並べて表示 |
| 食事保存 | 日時、写真、栄養、評価、メモ、タグ | タイムラインに追加される |
| うまさ評価 | 5段階評価 | 好み推定へ反映される |
| アルバム設定 | 「思い出に表示」ON/OFF | コンビニ飯などを非表示にできる |
| 好み推定 | 食材・料理系統・調理法・味・辛さの重みを算出 | 好みカードを表示 |
| 次のメシ | 好み、不足栄養、時間帯、粗い位置情報から候補を3件提示 | 推薦理由とスコア内訳を表示 |
| デモモード | サンプル食事・生成済み画像・店舗候補を同梱 | Azureが一時失敗しても主要画面を説明できる |

### Should: 時間が残れば

- メニュー写真をGPT-5.6で読み、候補の中からおすすめを選ぶ
- PWA対応
- 月別アルバム
- 栄養の7日トレンド
- SNS用キャプション生成
- Cloudflare Turnstile

### 今回切る機能

- Google Calendar連携
- Google Maps Placesなどの実店舗API
- フォロー、コメント、公開フィード
- 正式なユーザー登録・OAuth
- バーコードDBの大規模連携
- Vectorize、Durable Objects、Workflows
- 医療用途の栄養指導

これらはデモ完成を遅らせる一方、審査で見せたい中核体験への寄与が小さい。

---

## 5. ユーザー体験

### 画面1: ホーム

- 上部: 「次のメシ」カード
- 中部: 今日の栄養サマリー
- 下部: 最近の食事と思い出
- 主要CTA: 「メシを撮る」

### 画面2: 撮影・解析

1. 写真を撮る
2. アップロード直後にプレビューを表示
3. 「料理を見ています…」の進捗表示
4. 認識結果を編集可能なカードで表示

認識結果の例:

- 豚の生姜焼き 150g、信頼度82%
- 候補: 鶏の照り焼き / 豚の味噌焼き
- ご飯 180g
- キャベツ 60g

### 画面3: 修正・栄養

- 食材候補を横並びチップで選択
- 量は 0.5倍 / 1倍 / 1.5倍 またはグラム入力
- 修正後に栄養を即再計算
- 「推定値です」を明示
- 出典を折りたたみ表示

### 画面4: 写真加工

加工度をAPI呼び出し前に選ぶ。

- **自然**: 構図と料理を維持し、露出、色温度、ホワイトバランス、軽い影だけを調整
- **しっかり**: 盛り付け、背景、構図、ライティングを広告写真寄りに調整

「しっかり」は現実の記録写真ではなく、**AI演出されたSNS用画像**と表示する。生成画像から栄養を再計算してはいけない。

### 画面5: 保存

- うまさ: 1〜5
- また食べたい: ON/OFF
- 思い出アルバムに表示: ON/OFF
- 一言メモ

「いいね/バッド」と5段階評価の両方は冗長なので、MVPでは5段階に統一する。

### 画面6: 次のメシ

現在地の許可を求める。拒否時は「渋谷」「新宿」などのエリア選択へフォールバックする。

候補カード:

- 料理名
- 徒歩相当距離
- 好み一致
- 栄養補完
- 新規性
- 推薦理由

デモでは実店舗APIを使わず、緯度経度付きの店舗・メニューを15件程度シードする。ブラウザ位置情報とHaversine距離で近い候補を絞るため、位置情報を使った体験は実際に動く。

---

## 6. 推奨技術構成

```mermaid
flowchart LR
    U["スマホ / PC"] --> P["Cloudflare Pages<br/>React + Vite"]
    P --> W["Cloudflare Worker API<br/>Hono + TypeScript"]
    W --> D["D1<br/>食事・栄養・評価・推薦"]
    W --> R["R2 Standard<br/>原本・生成画像"]
    W --> A["Azure OpenAI Responses API<br/>GPT-5.6"]
    W --> I["Azure Image API<br/>GPT Image 2"]
    A --> S["Web Search<br/>栄養情報の出典"]
```

### モノレポ構成

```text
/
├── apps/
│   ├── web/                 # React + Vite、Cloudflare Pages
│   └── api/                 # Hono Worker
├── packages/
│   ├── shared/              # API契約、Zodスキーマ、共通型
│   └── ai/                  # Azure OpenAIアダプター、プロンプト
├── migrations/              # D1マイグレーション
├── seed/                    # 店舗・食事・栄養キャッシュ
├── fixtures/                # UI/API/AIが共通で使うモックJSON
├── apps/web/public/demo/    # デモ用の公開可能な画像
├── docs/
│   ├── architecture.md
│   ├── codex-build-log.md
│   └── demo-script.md
├── wrangler.jsonc
├── .dev.vars.example
├── .gitignore
└── README.md
```

### 技術選定

- フロント: React、Vite、TypeScript、Tailwind CSS
- API: Hono、TypeScript、Cloudflare Workers
- バリデーション: Zod
- DB: Cloudflare D1
- ファイル: Cloudflare R2 Standard
- AI: Azure OpenAI Responses API / Image API
- テスト: Vitest
- E2E: Playwrightは主要導線1本だけ

Azure SDKは使わず、Workerから標準 `fetch` でREST APIを呼ぶ。バンドルを小さくし、Cloudflare Workers無料プランのCPU・Workerサイズ制約に余裕を持たせる。

### 並行開発の境界

3台が互いの完成を待たずに進められるよう、依存方向を固定する。

```mermaid
flowchart LR
    C["packages/shared<br/>契約 v1"] --> F["PC 1<br/>apps/web"]
    C --> B["PC 2<br/>apps/api・D1・R2"]
    C --> A["PC 3<br/>packages/ai・fixtures・seed"]
    A --> B
    F --> E["統合・E2E"]
    B --> E
```

- PC 1は実APIを待たず、`fixtures` のJSONで全画面を実装する。
- PC 2はAzure実装を待たず、AIインターフェースのスタブでAPI、D1、R2を実装する。
- PC 3は画面やD1を待たず、純粋関数と固定fixtureでAzure連携を実装する。
- `packages/shared` の契約は開始30分でv1を固定し、その後はPC 1だけが変更をマージする。
- 共有契約の破壊的変更は禁止。必要なフィールドは原則optionalで追加する。

---

## 7. Cloudflare無料枠に収める設計

2026-07-18時点の公式情報を基準にする。

| サービス | 無料枠の主要値 | 本アプリの制限 |
|---|---:|---|
| Workers | 100,000リクエスト/日、CPU 10ms/呼び出し、メモリ128MB | 目標5,000リクエスト/日未満 |
| D1 | 5,000,000行read/日、100,000行write/日、合計5GB | 目標read 100,000行/日、write 10,000行/日未満 |
| R2 Standard | 10GB-month、Class A 100万/月、Class B 1,000万/月 | 常時2GB未満を目標 |
| Queues | 10,000操作/日、無料枠は保持24時間 | MVPでは使わない |

### 無料枠のための具体策

#### 1. 画像をブラウザで縮小

アップロード前に以下へ変換する。

- 長辺最大: 1600px
- 形式: WebP、非対応時JPEG
- 目標サイズ: 1枚1.5MB以下
- EXIFを削除

これによりR2容量、Worker通信量、Azureの画像入力コストを下げる。

#### 2. Workerで画像全体をメモリ展開しない

ブラウザから受け取った画像は `request.body` をR2へストリーミングする。R2から返す際もストリームをそのままResponseへ渡す。

GPT Image 2の結果はAzureからbase64で返るため、無料WorkersのCPU 10ms制約がリスクになる。MVPでは次の経路を採用する。

1. WorkerがAzureへ認証付きリクエスト
2. AzureのJSONレスポンスをWorkerが解析せずブラウザへストリーミング
3. ブラウザがbase64を画像Blobへ変換
4. BlobをWorkerへアップロードし、WorkerがR2へストリーミング保存

APIキーはWorker内に残り、重いbase64変換をユーザー端末へ逃がせる。

#### 3. QueuesをMVPから外す

Queuesは無料プランでも使えるが、通常1ジョブにつきwrite/read/deleteの約3操作を使う。今日の規模では、画像生成中にブラウザが接続を維持して進捗表示する方式の方が単純で、無料枠も消費しにくい。

提出後に利用者が増えた場合だけ、画像生成をQueueへ移し、ジョブポーリングを導入する。

#### 4. D1のフルスキャンを避ける

次の列にだけインデックスを作る。

- `meals(session_id, eaten_at)`
- `meal_items(meal_id)`
- `ratings(session_id, created_at)`
- `nutrition_cache(cache_key)`
- `recommendations(session_id, created_at)`

アルバムは `session_id + eaten_at` でページングし、1回20件までにする。全件取得を行わない。

#### 5. 栄養検索結果をキャッシュ

同じ食品を毎回Azure Web Searchで調べない。

- キャッシュキー: 正規化した食品名 + 商品名 + 量の単位
- TTL: 一般食品30日、商品情報7日
- 頻出食品100件はseedに含める

これによりCloudflare負荷だけでなくAzure料金も抑える。

#### 6. R2ライフサイクル

- ユーザー原本: 7日で削除
- SNS生成画像: 30日で削除
- デモ用固定画像: 削除対象外
- 1セッション: 原本5枚、生成画像2枚/日まで
- アプリ全体: 新規保存200MB/日で停止

#### 7. Cloudflare側の上限をアプリでも監視

D1に日次カウンタを置く。

- `api_requests`
- `image_upload_bytes`
- `azure_text_calls`
- `azure_image_calls`
- `web_search_calls`

上限の80%でライブAI機能を停止し、デモデータ閲覧へ切り替える。Cloudflareの無料枠を超えてから失敗するのではなく、アプリ側で先に止める。

---

## 8. Azure OpenAI構成

### 推奨デプロイ

| 用途 | 推奨 | 理由 |
|---|---|---|
| 写真認識・修正候補・好み推定・推薦 | `gpt-5.6-terra` | 品質とコストのバランス |
| 高精度な最終デモ | `gpt-5.6-sol` | 利用可能なら複雑な推論に強い |
| 画像加工 | `gpt-image-2` | 高品質な画像生成・編集 |

モデル名をコードへ直書きせず、Azureのデプロイ名を以下で指定する。

```dotenv
AZURE_OPENAI_ENDPOINT=
AZURE_OPENAI_API_KEY=
AZURE_OPENAI_TEXT_DEPLOYMENT=
AZURE_OPENAI_IMAGE_DEPLOYMENT=
AZURE_OPENAI_API_VERSION=
AZURE_WEB_SEARCH_TOOL=web_search
```

公開リポジトリには値を入れない。`.dev.vars.example` には空欄またはダミー値だけを記載する。

### APIの使い分け

#### GPT-5.6

Azure OpenAI Responses APIを使う。

- 食事写真を画像入力
- JSON Schemaに沿った構造化出力
- Web Searchによる栄養情報の参照
- 好みと候補メニューから推薦理由を生成

#### GPT Image 2

Azureの画像生成・編集APIを使う。

- 入力画像と加工プロンプトを送信
- 出力はbase64として受け取る
- ブラウザでBlob化してR2へ保存

### Web Searchの互換性対策

Microsoftのドキュメントには、旧プレビューの `web_search_preview` と現在推奨の `web_search` の記載が混在する可能性がある。次の順で当日スモークテストする。

1. `web_search`
2. AzureリージョンまたはAPIバージョンが拒否した場合のみ `web_search_preview`
3. 両方使えない場合は、seed済み栄養情報と「類似食品による概算」に切り替える

本番コードではツール名を環境変数にし、コード変更なしで切り替える。

Web Searchへ送るのは正規化した料理名・商品名だけにする。写真、正確な位置、ユーザーメモなどの個人情報は検索クエリへ含めない。

### Azure料金を抑える上限

- GPT-5.6解析: 1セッション5回/日
- 栄養Web Search: 1セッション3回/日
- GPT Image 2: 1セッション2回/日
- 再生成: 1回まで
- 画像品質: デモ中は `low` または `medium`
- プロンプトと出力上限を固定
- 全体日次上限をD1で管理

上限値はAzureの予算に応じて環境変数で変更できるようにする。

---

## 9. AI処理設計

### 9.1 食事認識

GPT-5.6には以下を返させる。

```json
{
  "mealTitle": "豚の生姜焼き定食",
  "items": [
    {
      "name": "豚の生姜焼き",
      "ingredients": ["豚肉", "玉ねぎ", "生姜だれ"],
      "estimatedGrams": 150,
      "confidence": 0.82,
      "alternatives": ["鶏の照り焼き", "豚の味噌焼き"]
    }
  ],
  "visibleEvidence": ["薄切り肉", "茶色いタレ", "千切りキャベツ"],
  "warnings": ["油と調味料の量は写真だけでは判断困難"]
}
```

ルール:

- 見えない材料を断定しない
- 量は幅も保持する
- 信頼度が低い項目には候補を出す
- アレルゲンを断定しない
- 生成画像ではなく原本だけを認識に使う

### 9.2 栄養計算

栄養値の優先順位:

1. 商品の公式栄養成分
2. 公的な食品成分情報
3. 信頼できる料理・チェーン公式情報
4. 複数の類似食品の中央値
5. GPT-5.6による概算

AIに最終合計を任せず、次の式をコードで計算する。

```text
摂取栄養 = 100gあたりの栄養 × 推定グラム / 100
```

出典ごとに以下を保存する。

- URL
- タイトル
- 取得日
- 100gまたは1食あたり
- 信頼度
- 商品完全一致 / 類似食品

画面では必ず「推定」「参考値」「医療判断には使用しない」を表示する。

### 9.3 写真加工プロンプト

#### 自然

```text
Edit this food photo for a natural, appetizing social post.
Preserve the exact food identity, ingredients, portion size, plate, and composition.
Only improve exposure, white balance, color accuracy, gentle contrast, and soft natural lighting.
Do not add, remove, enlarge, or replace any food.
No text, logo, hands, cutlery, or watermark.
```

#### しっかり

```text
Create an editorial-quality social media food photo based on this meal.
Keep the same dish identity and visible ingredients, but improve plating, background, camera angle, and restaurant-style lighting.
Do not introduce ingredients that could imply a different dish or allergen.
No text, logo, people, or watermark.
This output is an AI-styled memory image, not evidence for nutrition analysis.
```

### 9.4 好み推定

Vector DBは使わず、説明可能な重み付き特徴量で実装する。

特徴:

- 料理系統: 和食、中華、韓国、洋食など
- 主食: 米、麺、パン
- 食材: 肉、魚、野菜、豆
- 調理法: 焼く、揚げる、煮る、蒸す、生
- 味: 甘い、辛い、酸味、濃い、あっさり
- 食感: サクサク、柔らかい、もちもち

評価を `1=-2, 2=-1, 3=0, 4=+1, 5=+2` に変換し、直近の評価ほど重くする。GPT-5.6はタグ抽出と自然言語の要約に使い、スコア計算はコードで行う。

### 9.5 次のメシの推薦

候補ごとに以下を計算する。

```text
総合スコア =
  好み一致      35%
  栄養補完      30%
  距離          15%
  時間帯適合    10%
  新規性        10%
```

GPT-5.6にはスコアを捏造させず、計算済み上位候補とユーザー履歴を渡して推薦理由だけを生成させる。

---

## 10. データモデル

### `sessions`

匿名デモセッション。正式なユーザー認証の代わりに、Workerが署名したHttpOnly Cookieを使う。

- `id`
- `created_at`
- `last_seen_at`
- `coarse_area`
- `daily_text_calls`
- `daily_image_calls`

正確な緯度経度は永続保存しない。

### `meals`

- `id`
- `session_id`
- `title`
- `eaten_at`
- `original_image_key`
- `generated_image_key`
- `image_style`
- `rating`
- `would_eat_again`
- `show_in_memories`
- `memo`
- `total_kcal`
- `protein_g`
- `fat_g`
- `carbs_g`
- `salt_g`
- `fiber_g`
- `analysis_confidence`
- `created_at`

### `meal_items`

- `id`
- `meal_id`
- `name`
- `grams`
- `ingredients_json`
- `tags_json`
- `nutrition_json`
- `confidence`
- `user_corrected`

### `nutrition_sources`

- `id`
- `meal_item_id`
- `source_url`
- `source_title`
- `source_type`
- `match_type`
- `retrieved_at`

### `nutrition_cache`

- `cache_key`
- `normalized_name`
- `nutrition_json`
- `sources_json`
- `expires_at`

### `taste_profiles`

- `session_id`
- `feature`
- `weight`
- `evidence_count`
- `updated_at`

### `recommendations`

- `id`
- `session_id`
- `candidate_id`
- `score`
- `score_breakdown_json`
- `reason`
- `created_at`

---

## 11. API設計

| Method | Path | 用途 |
|---|---|---|
| `POST` | `/api/session` | 署名済み匿名セッション作成 |
| `POST` | `/api/uploads` | 原本をR2へストリーミング保存 |
| `POST` | `/api/meals/analyze` | GPT-5.6で食事認識 |
| `POST` | `/api/meals/:id/recalculate` | 修正後に栄養を再計算 |
| `POST` | `/api/meals/:id/generate-image` | Azure Image APIのレスポンスをストリーム中継 |
| `POST` | `/api/meals/:id/generated-image` | 生成画像をR2へ保存 |
| `PATCH` | `/api/meals/:id` | 評価・メモ・アルバム表示を更新 |
| `GET` | `/api/meals` | タイムライン |
| `GET` | `/api/memories` | 思い出アルバム |
| `GET` | `/api/taste-profile` | 好み推定 |
| `POST` | `/api/recommendations` | 次の食事候補を計算 |
| `GET` | `/api/images/:key` | セッション認可付き画像配信 |
| `GET` | `/api/health` | D1/R2/Azure設定の疎通状態 |

画像キーやmeal IDには `crypto.randomUUID()` を使い、元ファイル名を保存キーに使わない。

---

## 12. 公開リポジトリの秘密管理

### 絶対にコミットしないもの

- `AZURE_OPENAI_API_KEY`
- Azureリソースの秘密情報
- `.dev.vars`
- `.env`
- Cloudflare API token
- 本物のユーザー写真
- 正確な位置情報
- APIレスポンスを含むデバッグログ

### 必須の `.gitignore`

```gitignore
.dev.vars
.dev.vars.*
!.dev.vars.example
.env
.env.*
!.env.example
.wrangler/
dist/
node_modules/
playwright-report/
test-results/
*.log
```

### 本番の秘密

Cloudflare Worker Secretsへ登録する。

```bash
npx wrangler secret put AZURE_OPENAI_API_KEY
```

`wrangler.jsonc` の `vars` に秘密を入れない。`secrets.required` で必要な秘密名を宣言し、未設定のデプロイを失敗させる。

### 追加対策

- GitHub secret scanningを有効化
- push前に `git diff --cached` を確認
- CORSをPagesの本番URLとlocalhostだけに限定
- Azure APIをブラウザから直接呼ばない
- 画像MIMEとマジックバイトを検証
- 1枚2MB、1日5枚まで
- 外部へ返すエラーにAzureレスポンス全文を含めない
- ログはrequest ID、処理時間、ステータスだけ
- R2バケットを公開しない
- 画像配信はWorkerの認可ルート経由
- デモ終了後にAzureキーをローテーション

---

## 13. モックデータ計画

### 推奨データセット

最低12食を用意する。

| ケース | 役割 |
|---|---|
| 暗い自炊カレー | 写真加工のBefore/After |
| 盛り付けが雑な生姜焼き | 材料候補と量修正 |
| コンビニ弁当 | 商品栄養の検索とアルバム非表示 |
| ラーメン | 高塩分から次の食事提案 |
| サラダチキン | 高たんぱく傾向 |
| 寿司 | 好み推定 |
| 麻婆豆腐 | 辛い料理の好み |
| パスタ | 洋食傾向 |
| 焼き魚定食 | 栄養補完 |
| フォー | 次の食事おすすめ候補 |
| おにぎり | 少量・簡易食 |
| デザート | 甘味の好み |

### 画像の扱い

- ユーザー提供写真は許可を確認して使用
- 人物、住所、レシート情報を含めない
- デモ用AI画像は `public/demo` に置き、READMEでAI生成と明示
- 原本と加工後のペアを4組用意
- ライブ生成が失敗した場合は、同じ入力に対する生成済み結果を表示

### デモモード

`VITE_DEMO_MODE=true` で以下を利用できるようにする。

- 解析済みJSON
- 栄養出典
- 生成済みBefore/After
- 好みプロフィール
- 位置情報付き候補店舗

ただし最終デモでは最低1回、GPT-5.6のライブ解析を見せる。

---

## 14. 3台PCでの並行実装計画

### 14.1 担当とブランチ

| PC | ブランチ | 主担当 | 編集してよい範囲 | 触らない範囲 |
|---|---|---|---|---|
| PC 1 | `codex/frontend` | フロント、統合リード、E2E、Pages | `apps/web/**`, `packages/shared/**`, `docs/demo-script.md` | `apps/api/**`, `packages/ai/**`, `migrations/**` |
| PC 2 | `codex/cloudflare-api` | Worker、D1、R2、セキュリティ、Workerデプロイ | `apps/api/**`, `migrations/**`, `wrangler.jsonc` | `apps/web/**`, `packages/ai/**` |
| PC 3 | `codex/azure-ai` | GPT-5.6、Web Search、GPT Image 2、fixture、seed | `packages/ai/**`, `fixtures/**`, `seed/**`, `apps/web/public/demo/**` | `apps/web/src/**`, `apps/api/**`, `migrations/**` |

PC 1をインテグレーターとし、`main` へのマージと競合解消はPC 1だけが行う。PC 2だけがWorker本番環境を操作し、PC 1だけがPages本番環境を操作する。PC 3は本番デプロイを行わない。

### 14.2 開始30分で全員が固定するもの

最初の30分だけは、3人が同じ契約を確認する。

#### リポジトリ

1. PC 1がモノレポを作成
2. `main` へ最初のコミットをpush
3. PC 2とPC 3がpull
4. 各自の担当ブランチを作成
5. 以降は担当ディレクトリ以外を編集しない

#### API契約

`packages/shared` に以下のZod SchemaとTypeScript型を置き、`contract-v1` タグを付ける。

- `MealAnalysis`
- `MealItem`
- `NutritionFacts`
- `NutritionSource`
- `TasteProfile`
- `Recommendation`
- `ApiError`

共通エラー形式:

```json
{
  "error": {
    "code": "AZURE_TIMEOUT",
    "message": "解析に時間がかかっています",
    "retryable": true,
    "requestId": "uuid"
  }
}
```

PC 1はfixtureを直接importせず、実APIと同じ形を返す `apiClient` のモック実装を使う。これにより統合時はbase URLを切り替えるだけで済む。

#### AIインターフェース

PC 2とPC 3は以下を契約として共有する。

```ts
interface AiProvider {
  analyzeMeal(input: AnalyzeMealInput): Promise<MealAnalysis>;
  lookupNutrition(input: NutritionLookupInput): Promise<NutritionLookupResult>;
  explainRecommendation(input: RecommendationInput): Promise<string>;
  proxyImageEdit(input: ImageEditInput): Promise<Response>;
}
```

PC 2は最初に `MockAiProvider` を用意し、PC 3は同じinterfaceを実装した `AzureAiProvider` を納品する。

### 14.3 PC 1 — フロント・統合担当

#### Phase A: 0:00–0:30

- モノレポと共通契約を作成
- ブランチ運用を開始
- fixtureのファイル名だけ作成
- PC 2、PC 3へ契約v1を共有

#### Phase B: 0:30–3:00

- スマホ優先レイアウト
- ホーム
- 写真選択・ブラウザ縮小・EXIF除去
- 解析中UI
- 認識結果の候補チップ
- 量スライダー
- 栄養カードと出典表示
- fixtureで一連の導線を完成

完了条件: バックエンドなしで「撮る→修正→栄養」までデモできる。

#### Phase C: 3:00–5:00

- Before/After UI
- うまさ5段階
- メモとアルバム表示
- 思い出グリッド
- 次のメシ3候補
- 位置情報拒否時のエリア選択

完了条件: fixtureだけで全デモシナリオを操作できる。

#### Phase D: 5:00–7:00

- PC 2のAPIと結合
- PC 3のfixture/生成画像を結合
- エラー、再試行、デモモード
- 主要E2E
- スマホ実機確認

#### Phase E: 7:00–9:00

- Pages本番デプロイ
- READMEのUI・デモ部分
- 動画収録の操作担当
- `main` の最終統合

### 14.4 PC 2 — Cloudflare API・データ担当

#### Phase A: 0:00–0:30

- Cloudflareログイン確認
- D1、R2、Worker作成可否を確認
- PC 1の契約v1を取得

#### Phase B: 0:30–2:30

- Hono Worker
- 匿名署名セッション
- D1マイグレーション
- R2ストリーミングアップロード/配信
- 食事CRUD
- タイムライン
- `MockAiProvider` で解析APIを動かす

完了条件: curlでsession、upload、meal保存、meal取得が動く。

#### Phase C: 2:30–4:30

- 栄養キャッシュ
- 好みスコア
- 推薦スコア
- 店舗/メニューseed読込
- ページングとインデックス
- 画像・リクエスト上限

完了条件: AzureなしでAPI全体がfixtureを返せる。

#### Phase D: 4:30–6:30

- PC 3の `AzureAiProvider` を組み込み
- Azureタイムアウト
- Web Searchフォールバック
- GPT Image 2のストリーム中継
- CORS、エラー、構造化ログ
- D1日次カウンタ

#### Phase E: 6:30–8:00

- D1本番マイグレーション
- R2ライフサイクル
- Worker Secrets
- Worker本番デプロイ
- 本番URLをPC 1へ共有
- APIスモークテスト

#### Phase F: 8:00–9:00

- READMEのCloudflareセットアップ
- 無料枠と秘密管理の確認
- デモ中のログ監視

### 14.5 PC 3 — Azure AI・デモデータ担当

#### Phase A: 0:00–0:45

最重要のGo/No-Go確認を担当する。

- GPT-5.6デプロイ
- GPT Image 2デプロイ
- Responses APIの画像入力
- 構造化出力
- `web_search` の疎通
- 画像編集の疎通

結果を「成功/失敗、リージョン、デプロイ名、必要なAPIバージョン」だけPC 2へ共有する。APIキーはチャットやリポジトリへ貼らない。

#### Phase B: 0:45–2:30

- `AzureAiProvider`
- 食事認識プロンプト
- JSON Schema検証
- 再試行1回
- タイムアウト
- 解析fixtureを4種類作成

完了条件: 固定写真に対して `MealAnalysis` v1を返す。

#### Phase C: 2:30–4:00

- 栄養Web Search
- 出典抽出
- 栄養値正規化
- 頻出食品seed
- Web Search不使用のフォールバック

完了条件: 生姜焼き、コンビニ弁当、ラーメンの栄養と出典が返る。

#### Phase D: 4:00–5:30

- GPT Image 2の自然/しっかり
- 画像編集fixture
- Before/Afterを最低4組
- 生成失敗時の固定結果

完了条件: PC 1がAPIなしでも画像加工デモを完成できる素材がある。

#### Phase E: 5:30–7:00

- 好みタグ抽出
- 推薦理由生成
- 12食の履歴seed
- 15件の店舗/メニューseed
- `packages/ai` の単体テスト
- PC 2へ引き渡し

#### Phase F: 7:00–9:00

- READMEのAzure設定
- プロンプトとAI利用箇所の説明
- Codex build log
- 動画の技術説明原稿
- ライブAPIの予備確認

### 14.6 同期ポイント

長い会議は行わず、以下だけ同期する。

| 時刻 | 確認内容 | 最大時間 |
|---|---|---:|
| T+0:30 | contract-v1、ブランチ、Azure Go/No-Go | 10分 |
| T+2:30 | 各担当の最初の動作物 | 10分 |
| T+4:30 | APIとAIの結合、UI fixture完成 | 15分 |
| T+6:30 | `main` で主要導線を通す | 20分 |
| T+7:30 | 機能凍結、デプロイ、README | 10分 |
| T+8:15 | 動画リハーサル、提出確認 | 15分 |

同期時の報告は次の3点だけにする。

1. 完了したもの
2. 次の同期までに完了するもの
3. 他PCを止めるブロッカー

### 14.7 Git運用

- `main` は常に起動可能に保つ。
- 作業ブランチへ直接force pushしない。
- 30〜45分ごとに小さくcommitする。
- PRは担当ディレクトリごとに作る。
- PC 1がPRをマージする。
- `packages/shared`、`package.json`、lockfileの変更はPC 1だけが行う。
- PC 2とPC 3が新規依存を必要とする場合、PC 1へ依存名と理由を送り、PC 1が追加する。
- `.dev.vars`、`.env`、Azureレスポンス原文をcommitしない。
- 競合解消のために他担当の変更を削除しない。

推奨PR順:

1. PC 2: D1/R2とMock API
2. PC 3: Azure providerとfixture
3. PC 2: Azure provider統合
4. PC 1: 実API接続とE2E
5. PC 1: README・デモ最終版

### 14.8 各PCのローカル設定

#### PC 1

```dotenv
VITE_API_BASE_URL=http://localhost:8787
VITE_DEMO_MODE=true
```

Azureキーは不要。

#### PC 2

Cloudflareローカルbindingと、統合時だけAzureの秘密を使用する。普段は `AI_PROVIDER=mock` で開発する。

#### PC 3

Azure OpenAIの秘密だけをローカル `.dev.vars` に置く。Cloudflare本番資格情報は不要。

Azureキーを扱うPCをPC 2とPC 3に限定し、PC 1には渡さない。共有が必要な場合も安全な秘密共有手段を使い、Slack、GitHub Issue、Codexの会話へ貼らない。

### 14.9 統合時の受け入れ条件

#### PC 1からの納品

- 全画面がfixtureで操作可能
- 実API/モックを環境変数で切替可能
- 画像を1.5MB以下へ縮小
- スマホ幅で崩れない

#### PC 2からの納品

- `/api/health` が成功
- D1 migrationが新規環境で通る
- R2 upload/getがストリームで動く
- MockAiProviderで全APIを試せる
- 無料枠上限と秘密管理が有効

#### PC 3からの納品

- `AzureAiProvider` が共通interfaceを実装
- GPT-5.6解析fixtureが4件以上
- GPT Image 2のBefore/Afterが4組以上
- Azure不通時のフォールバック
- プロンプトとテスト

### 14.10 統合失敗時の切り戻し

- Azure認識が未完: PC 3の解析fixtureを使用
- Web Searchが未完: 栄養seedと概算を使用
- GPT Image 2中継が未完: 生成済みBefore/Afterを使用
- D1が未完: ブラウザのインメモリfixtureを使用
- 位置情報が未完: 渋谷固定の店舗seedを使用
- 本番APIが未完: Pagesのデモモードを公開

ただし最終提出では、最低でもGPT-5.6の写真解析と、食事保存の本番経路は動作させる。

### 14.11 時間が不足した場合

次の順で切る。

1. メニュー写真読み取り
2. 7日栄養グラフ
3. PWA
4. SNSキャプション
5. ライブ位置情報を固定エリア選択へ変更

写真認識、修正、栄養、画像加工、次の食事の5つは切らない。

---

## 15. テスト計画

### 単体テスト

- グラム換算
- 栄養合計
- 評価から好み重みへの変換
- 推薦スコア
- 距離計算
- キャッシュキー正規化
- 日次上限

### APIテスト

- 不正MIMEの拒否
- 2MB超過の拒否
- 未認可画像キーの拒否
- Azureタイムアウト
- JSON不正時の再試行
- Web Search未対応時のseedフォールバック
- 日次上限到達時のデモモード

### E2E

1本の主要導線を自動化する。

```text
写真選択
→ 解析
→ 豚肉を鶏肉へ修正
→ 量を変更
→ 栄養再計算
→ 自然加工
→ 評価5で保存
→ タイムライン確認
→ 次のメシ提案確認
```

### 手動テスト

- iPhone Safari
- Android Chrome
- デスクトップChrome
- 位置情報許可/拒否
- 低速回線
- Azure APIを意図的に無効化した状態

---

## 16. デモ動画構成（3分未満）

### 0:00–0:20 — 課題

「食事記録は面倒で、記録した情報が次の食事に活かされない」と説明。

### 0:20–0:55 — 撮影と認識

- 見栄えの悪い食事写真を投入
- GPT-5.6が料理、材料、量を認識
- 豚肉/鶏肉、量を候補チップで修正

### 0:55–1:20 — 栄養

- カロリーと主要栄養素
- 商品一致、公的情報、類似食品の出典
- 概算の確度

### 1:20–1:45 — 写真加工

- 「自然」を選択
- GPT Image 2のBefore/After
- SNS用画像として保存

### 1:45–2:20 — 記憶と好み

- うまさ5で保存
- 思い出アルバム
- 「辛い麺、鶏料理、蒸し料理が好き」などの推定

### 2:20–2:40 — 次のメシ

- 現在地と栄養不足からおすすめ
- 「なぜこれか」を表示

### 2:40–2:55 — Codexと技術

- Codexで設計、実装、D1スキーマ、テスト、セキュリティ確認、デプロイを加速
- 実行時はAzure OpenAI上のGPT-5.6とGPT Image 2
- Cloudflare Pages/Workers/D1/R2の無料枠中心構成

### 2:55–3:00 — 締め

「食べた記憶を、次の一食へ。」

---

## 17. READMEに必ず含める内容

1. 30秒で分かるプロジェクト説明
2. デモURL
3. デモ動画URL
4. スクリーンショット
5. アーキテクチャ
6. 使用技術
7. GPT-5.6を使う箇所
8. GPT Image 2を使う箇所
9. Codexが加速した箇所
10. ローカルセットアップ
11. Azureデプロイ名と環境変数
12. Cloudflare D1/R2作成方法
13. マイグレーションとseed
14. デモモード
15. テスト方法
16. 無料枠と利用制限
17. 栄養値の免責
18. プライバシーと削除期間
19. ライセンス
20. `/feedback` Session IDの取得手順

### Codexの利用実績として残すもの

`docs/codex-build-log.md` に以下を記録する。

- Codexへ依頼した主要タスク
- Codexが提案した設計判断
- 人間が変更した判断と理由
- 作成されたテスト
- セキュリティレビュー内容
- デプロイ時に解決した問題

動画では「Codexで全部作った」ではなく、具体的に次を説明する。

- 要件をMVPへ絞った
- Cloudflare無料枠に合わせてストリーミング設計へした
- D1スキーマと栄養計算を実装した
- Azure OpenAIとのAPI差分を吸収した
- 実機テストと公開リポジトリの秘密管理を確認した

---

## 18. 審査基準への対応

### Technological Implementation

- GPT-5.6の画像理解、構造化出力、Web Search、推薦理由生成
- GPT Image 2の画像編集
- D1/R2を含む動くCloudflare構成
- AIに計算を丸投げしない決定的な栄養・推薦スコア
- Azure API差分、無料枠、タイムアウトへのフォールバック

### Design

- 撮る→直す→理解する→残す→次を決める、という一貫した導線
- 信頼度、出典、AI加工ラベル
- スマホ中心の操作
- コンビニ飯を思い出から隠せる細かな体験

### Potential Impact

- 食事記録が続かない人
- 次に何を食べるか毎日迷う人
- 健康も楽しさも両立したい人
- 食事写真を思い出として残したい人

### Quality of the Idea

栄養スキャナー、画像加工、推薦を別々の機能として並べず、食の記憶から次の食事を作る循環として統合する。

---

## 19. リスクと対策

| リスク | 対策 |
|---|---|
| GPT-5.6のAzureクォータがない | 最初の30分で確認し、必要なら即時申請・対応リージョンへデプロイ |
| GPT Image 2が利用できない | 最初にスモークテスト。Azureで事前生成したデモ画像も保持 |
| 画像生成が遅い | 進捗UI、medium以下、1回だけ生成、生成済みデモ |
| Worker CPU 10msを超える | 画像をストリーミングし、base64変換をブラウザへ移す |
| 栄養検索が遅い/高い | seed、D1キャッシュ、検索回数制限 |
| 栄養が不正確 | 根拠、信頼度、量修正、概算ラベル、免責 |
| 位置情報を拒否される | 手動エリア選択 |
| 公開APIが悪用される | 署名Cookie、日次上限、画像枚数制限、必要ならTurnstile |
| 秘密がGitに入る | Worker Secrets、ignore、secret scanning、キーのローテーション |
| デモ中にAzureが落ちる | デモモードと生成済み結果 |

---

## 20. Go / No-Goチェックリスト

### 開発開始前

- [ ] GPT-5.6デプロイ作成済み
- [ ] GPT Image 2デプロイ作成済み
- [ ] Azure Responses API疎通
- [ ] Azure画像編集API疎通
- [ ] Web Search疎通
- [ ] Cloudflareログイン済み

### デプロイ前

- [ ] `.dev.vars` と `.env` がGit追跡されていない
- [ ] AzureキーがWorker Secretにある
- [ ] D1 migration適用済み
- [ ] R2バケットは非公開
- [ ] R2ライフサイクル設定済み
- [ ] CORS allowlist設定済み
- [ ] 画像サイズと日次上限が有効
- [ ] デモモードが動く

### 提出前

- [ ] 公開URL
- [ ] 公開または共有済みリポジトリ
- [ ] README
- [ ] sample data
- [ ] セットアップ手順
- [ ] 3分未満のYouTube動画
- [ ] CodexとGPT-5.6の利用説明
- [ ] `/feedback` Session ID
- [ ] LICENSE
- [ ] 主要導線をスマホで再確認

---

## 21. 公式参考資料

### Cloudflare

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Workers pricing and D1 free limits](https://developers.cloudflare.com/workers/platform/pricing/)
- [D1 Workers Binding API](https://developers.cloudflare.com/d1/worker-api/)
- [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
- [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/)
- [Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- [Pages Functions bindings](https://developers.cloudflare.com/pages/functions/bindings/)

### Microsoft Azure

- [Azure OpenAI reasoning models and GPT-5.6 availability](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/reasoning)
- [Foundry model catalog](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure)
- [Region availability](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure-region-availability)
- [Azure OpenAI image generation models](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/dall-e)
- [Azure OpenAI Web Search](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/web-search)
- [Azure OpenAI REST API reference](https://learn.microsoft.com/en-us/azure/foundry/openai/reference)

---

## 22. 最終的な成功条件

今日のデモが成功したと言える状態は次の通り。

1. 実際の食事写真1枚をGPT-5.6が解析する
2. ユーザーが認識結果と量を簡単に修正できる
3. 栄養値とクリック可能な根拠を表示する
4. GPT Image 2のBefore/Afterを表示する
5. 食事を評価して思い出に保存する
6. 評価履歴、栄養、時間、位置から次のメシを3件提案する
7. Azure障害時にもデモモードで一連の価値を説明できる
8. 秘密情報が公開リポジトリに存在しない
9. Cloudflare側の利用量が無料枠内に抑制される
10. READMEと3分未満の動画だけで審査員が再現・理解できる
