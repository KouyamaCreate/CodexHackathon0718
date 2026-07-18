# Cloudflare Worker integration

This package is ready to connect to the API implementation on
`codex/cloudflare-api`. Merge both branches, add `@meshinext/ai` as a workspace
dependency of `apps/api`, then construct the live provider as follows:

```ts
import {
  AzureAiProvider,
  AzureCloudflareAiProvider,
  loadAzureAiConfig,
} from "@meshinext/ai";

function aiProvider(c: ApiContext): AiProvider {
  if ((c.env.AI_PROVIDER ?? "mock") === "mock") {
    return new MockAiProvider();
  }

  const azure = new AzureAiProvider(loadAzureAiConfig(c.env));
  return new AzureCloudflareAiProvider(azure, c.env.IMAGES);
}
```

Add these secret/config fields to the Worker's `Bindings` type:

```ts
AZURE_OPENAI_ENDPOINT: string;
AZURE_OPENAI_API_KEY: string;
AZURE_OPENAI_TEXT_DEPLOYMENT: string;
AZURE_OPENAI_IMAGE_DEPLOYMENT?: string;
AZURE_OPENAI_IMAGE_API_VERSION?: string;
AZURE_WEB_SEARCH_TOOL?: "web_search" | "web_search_preview";
```

Use Wrangler secrets for deployed credentials:

```bash
npx wrangler secret put AZURE_OPENAI_API_KEY
```

The endpoint and deployment names are not credentials and may be regular
Worker variables. Keep the API key and session signing secret out of
`wrangler.jsonc`, GitHub Actions logs, screenshots, demo video, and client-side
environment variables.

## Usage accounting

One live meal analysis makes two Azure text requests:

1. GPT vision recognition
2. Web Search-backed nutrition lookup

The API branch currently increments `azure_text_calls` once before
`provider.analyzeMeal`. Change that increment to two (or reserve two calls
atomically) before enabling `AI_PROVIDER=azure`. Image editing remains one
Azure image request.

Keep `AI_PROVIDER=mock` as the default. Enable live Azure only in local
`.dev.vars` or deployed Worker configuration after the exact Azure deployment
names have been verified.
