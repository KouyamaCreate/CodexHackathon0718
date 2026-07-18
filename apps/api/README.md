# MeshiNext Worker API

PC2担当のCloudflare Workerです。Hono、D1、R2を使用します。

## PC1への依存追加依頼

ルートworkspaceへ次を追加してください（`package.json` とlockfileはPC1管理のため、このブランチでは変更しません）。

- runtime: `hono`
- dev: `wrangler`, `typescript`, `@cloudflare/workers-types`, `vitest`, `@cloudflare/vitest-pool-workers`

## ローカル設定

秘密値は `.dev.vars` に置き、コミットしません。

```dotenv
SESSION_SIGNING_SECRET=32文字以上のランダム値
```

ローカルD1へmigrationを適用して起動します。

```bash
npx wrangler d1 migrations apply meshinext-db --local
npx wrangler dev
```
