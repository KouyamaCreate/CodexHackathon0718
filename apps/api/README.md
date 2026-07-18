# MeshiNext Worker API

PC2担当のCloudflare Workerです。Hono、D1、R2を使用します。

## PC1への依存追加依頼

ルートworkspaceへ次を追加してください（`package.json` とlockfileはPC1管理のため、このブランチでは変更しません）。

- runtime: `hono`
- dev: `wrangler`, `typescript`, `@cloudflare/workers-types`, `vitest`, `@cloudflare/vitest-pool-workers`

## ローカル設定

秘密値は `.dev.vars` に置き、コミットしません。
`wrangler.jsonc` のD1 `database_id` はローカル用のゼロUUIDなので、D1作成後に実IDへ置換します。

```dotenv
SESSION_SIGNING_SECRET=32文字以上のランダム値
```

ローカルD1へmigrationを適用して起動します。

```bash
npx wrangler d1 migrations apply meshinext-db --local
npx wrangler dev
```

## 実装済みAPI

- `POST /api/session`
- `POST /api/uploads`
- `POST /api/meals/analyze`（Mock provider）
- `POST /api/meals/:id/recalculate`
- `POST /api/meals/:id/generate-image`（Mock/Azureレスポンス中継）
- `POST /api/meals/:id/generated-image`（`x-image-style: natural|editorial`）
- `GET /api/meals` / `GET /api/meals/:id`
- `PATCH /api/meals/:id`
- `GET /api/memories`
- `GET /api/taste-profile`
- `POST /api/recommendations`
- `GET /api/images/:key`
- `GET /api/health`

依存導入前でも、Node.js 24以降では純粋関数のテストを実行できます。

```bash
node --test --experimental-strip-types apps/api/test/*.test.ts
```
