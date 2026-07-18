# @meshinext/ai

Worker-compatible Azure OpenAI adapter for MeshiNext.

## Environment

Required for GPT-5.6:

```dotenv
AZURE_OPENAI_ENDPOINT=https://YOUR-RESOURCE.openai.azure.com
AZURE_OPENAI_API_KEY=
AZURE_OPENAI_TEXT_DEPLOYMENT=
```

`AZURE_OPENAI_DEPLOYMENT` is accepted as a legacy alias for
`AZURE_OPENAI_TEXT_DEPLOYMENT`.

Required for image editing:

```dotenv
AZURE_OPENAI_IMAGE_DEPLOYMENT=
AZURE_OPENAI_IMAGE_API_VERSION=2025-04-01
```

Optional:

```dotenv
AZURE_WEB_SEARCH_TOOL=web_search
AZURE_OPENAI_TIMEOUT_MS=45000
AZURE_OPENAI_MAX_RETRIES=1
```

Never commit `.dev.vars`.

## Commands

```bash
npm install
npm test
npm run typecheck
npm run smoke -- ../../.dev.vars
```

The smoke test prints feature status only. It never prints credentials or full
upstream response bodies.
