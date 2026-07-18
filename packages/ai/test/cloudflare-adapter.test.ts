import assert from "node:assert/strict";
import test from "node:test";
import { AzureCloudflareAiProvider } from "../src/cloudflare-adapter.ts";
import type { AiProvider } from "../src/types.ts";

const azure = {
  async analyzeMeal() {
    return {
      mealTitle: "カレーライス",
      items: [{
        name: "カレーライス",
        ingredients: ["ご飯", "カレー"],
        estimatedGrams: 400,
        minGrams: 320,
        maxGrams: 480,
        confidence: 0.9,
        alternatives: [],
        tags: ["洋食"],
      }],
      visibleEvidence: ["茶色いルー"],
      warnings: ["概算です"],
      overallConfidence: 0.9,
    };
  },
  async lookupNutrition() {
    return {
      items: [{
        normalizedName: "カレーライス",
        matchedName: "カレーライス",
        matchType: "exact_food" as const,
        confidence: 0.8,
        per100g: {
          basisGrams: 100,
          caloriesKcal: 120,
          proteinG: 3,
          fatG: 4,
          carbsG: 18,
          saltG: 1,
          fiberG: 1.5,
        },
        sources: [{
          url: "https://example.test/nutrition",
          title: "Public data",
          sourceType: "government" as const,
          retrievedAt: "2026-07-18T00:00:00.000Z",
        }],
        notes: [],
      }],
      searchedWeb: true,
      citations: [],
    };
  },
  async explainRecommendation() {
    return "おすすめです。";
  },
  async proxyImageEdit() {
    return Response.json({ data: [{ b64_json: "image" }] });
  },
} satisfies AiProvider;

const images = {
  async get(key: string) {
    if (key === "missing") {
      return null;
    }
    return {
      async arrayBuffer() {
        return Uint8Array.from([1, 2, 3]).buffer;
      },
      httpMetadata: { contentType: "image/jpeg" },
    };
  },
};

test("adapts an R2 image and Azure results to the Worker contract", async () => {
  const provider = new AzureCloudflareAiProvider(azure, images);
  const result = await provider.analyzeMeal({
    imageKey: "original/session/meal.jpg",
  });

  assert.equal(result.mealTitle, "カレーライス");
  assert.equal(result.confidence, 0.9);
  assert.equal(result.items[0]?.nutrition.kcal, 120);
  assert.equal(result.items[0]?.confidence, 0.8);
});

test("adapts single-item nutrition sources", async () => {
  const provider = new AzureCloudflareAiProvider(azure, images);
  const result = await provider.lookupNutrition({ name: "カレーライス" });

  assert.equal(result.sources[0]?.sourceType, "public");
  assert.equal(result.sources[0]?.matchType, "exact");
});

test("loads the original R2 image for image editing", async () => {
  const provider = new AzureCloudflareAiProvider(azure, images);
  const response = await provider.proxyImageEdit({
    imageKey: "original/session/meal.jpg",
    style: "natural",
  });

  assert.equal(response.ok, true);
});

test("rejects missing R2 images", async () => {
  const provider = new AzureCloudflareAiProvider(azure, images);
  await assert.rejects(
    () => provider.analyzeMeal({ imageKey: "missing" }),
    /Meal image was not found/,
  );
});
