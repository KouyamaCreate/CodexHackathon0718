import assert from "node:assert/strict";
import test from "node:test";
import { AzureAiProvider } from "../src/client.ts";
import type { AzureAiConfig } from "../src/config.ts";
import { AzureAiError } from "../src/errors.ts";
import type { MealAnalysis } from "../src/types.ts";

const baseConfig: AzureAiConfig = {
  endpoint: "https://example-resource.openai.azure.com",
  apiKey: "top-secret-key",
  textDeployment: "gpt-5.6-terra-demo",
  imageDeployment: "gpt-image-2-demo",
  imageApiVersion: "2025-04-01",
  webSearchTool: "web_search",
  timeoutMs: 1_000,
  maxRetries: 1,
};

const analysis: MealAnalysis = {
  mealTitle: "豚の生姜焼き定食",
  items: [
    {
      name: "豚の生姜焼き",
      ingredients: ["豚肉", "玉ねぎ"],
      estimatedGrams: 150,
      minGrams: 120,
      maxGrams: 180,
      confidence: 0.86,
      alternatives: ["豚の味噌焼き"],
      tags: ["和食", "焼く", "肉"],
    },
  ],
  visibleEvidence: ["薄切り肉", "茶色いタレ"],
  warnings: ["調味料の量は推定"],
  overallConfidence: 0.84,
};

test("analyzeMeal sends a private v1 Responses request and validates output", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const provider = new AzureAiProvider(baseConfig, {
    fetch: async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return Response.json({ output_text: JSON.stringify(analysis) });
    },
  });

  const result = await provider.analyzeMeal({
    imageUrl: "data:image/jpeg;base64,AA==",
  });

  assert.equal(result.mealTitle, analysis.mealTitle);
  assert.equal(
    capturedUrl,
    "https://example-resource.openai.azure.com/openai/v1/responses",
  );
  assert.equal(
    new Headers(capturedInit?.headers).get("api-key"),
    "top-secret-key",
  );
  const body = JSON.parse(String(capturedInit?.body)) as {
    store: boolean;
    model: string;
    input: Array<{ content: Array<{ type: string }> }>;
  };
  assert.equal(body.store, false);
  assert.equal(body.model, "gpt-5.6-terra-demo");
  assert.equal(body.input[0]?.content[1]?.type, "input_image");
});

test("retries a rate-limited request once", async () => {
  let calls = 0;
  const delays: number[] = [];
  const provider = new AzureAiProvider(baseConfig, {
    fetch: async () => {
      calls += 1;
      if (calls === 1) {
        return Response.json(
          { error: { message: "rate limited" } },
          { status: 429, headers: { "retry-after": "0" } },
        );
      }
      return Response.json({ output_text: "OK" });
    },
    sleep: async (milliseconds) => {
      delays.push(milliseconds);
    },
  });

  const status = await provider.healthCheck();
  assert.equal(status.text.ok, true);
  assert.equal(calls, 2);
  assert.deepEqual(delays, [0]);
});

test("lookupNutrition enables web search and preserves URL citations", async () => {
  let requestBody: Record<string, unknown> = {};
  const provider = new AzureAiProvider(baseConfig, {
    now: () => new Date("2026-07-18T00:00:00.000Z"),
    fetch: async (_url, init) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Response.json({
        output: [
          { type: "web_search_call", status: "completed" },
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  items: [
                    {
                      normalizedName: "白飯",
                      matchedName: "水稲めし 精白米",
                      matchType: "exact_food",
                      confidence: 0.9,
                      per100g: {
                        basisGrams: 100,
                        caloriesKcal: 156,
                        proteinG: 2.5,
                        fatG: 0.3,
                        carbsG: 37.1,
                        saltG: 0,
                        fiberG: 1.5,
                      },
                      sources: [],
                      notes: [],
                    },
                  ],
                }),
                annotations: [
                  {
                    type: "url_citation",
                    url: "https://fooddb.mext.go.jp/",
                    title: "食品成分データベース",
                  },
                ],
              },
            ],
          },
        ],
      });
    },
  });

  const result = await provider.lookupNutrition({
    items: [{ name: "白飯", grams: 180 }],
  });

  assert.equal(result.searchedWeb, true);
  assert.equal(result.citations.length, 1);
  assert.equal(result.items[0]?.sources[0]?.url, "https://fooddb.mext.go.jp/");
  assert.deepEqual(requestBody.tools, [{ type: "web_search" }]);
});

test("proxyImageEdit returns the unparsed upstream image response", async () => {
  let capturedUrl = "";
  let capturedBody: BodyInit | null | undefined;
  const upstream = new Response(
    JSON.stringify({ data: [{ b64_json: "encoded-image" }] }),
    { headers: { "content-type": "application/json" } },
  );
  const provider = new AzureAiProvider(baseConfig, {
    fetch: async (url, init) => {
      capturedUrl = String(url);
      capturedBody = init?.body;
      return upstream;
    },
  });

  const response = await provider.proxyImageEdit({
    image: new Blob(["image"], { type: "image/jpeg" }),
    filename: "meal.jpg",
    style: "natural",
  });

  assert.equal(response, upstream);
  assert.match(capturedUrl, /gpt-image-2-demo\/images\/edits/);
  assert.ok(capturedBody instanceof FormData);
  assert.equal(capturedBody.get("quality"), "medium");
});

test("maps authentication errors without echoing the API key", async () => {
  const provider = new AzureAiProvider(
    { ...baseConfig, maxRetries: 0 },
    {
      fetch: async () =>
        Response.json(
          { error: { message: "Access denied" } },
          { status: 401 },
        ),
    },
  );

  await assert.rejects(
    provider.healthCheck(),
    (error: unknown) =>
      error instanceof AzureAiError &&
      error.code === "AZURE_AUTH" &&
      !error.message.includes(baseConfig.apiKey),
  );
});

