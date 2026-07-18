import { AzureAiError } from "./errors.ts";
import type {
  AiProvider as AzureAiOperations,
  MealAnalysis as AzureMealAnalysis,
  NutritionLookupItem,
  NutritionSource,
} from "./types.ts";

export interface CloudflareImageObject {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string };
}

export interface CloudflareImageBucket {
  get(key: string): Promise<CloudflareImageObject | null>;
}

export interface WorkerNutritionFacts {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG: number;
}

export interface WorkerMealAnalysis {
  mealTitle: string;
  items: Array<{
    name: string;
    ingredients: string[];
    estimatedGrams: number;
    confidence: number;
    alternatives: string[];
    nutrition: WorkerNutritionFacts;
    tags: string[];
  }>;
  visibleEvidence: string[];
  warnings: string[];
  confidence: number;
}

export interface WorkerNutritionLookupResult {
  normalizedName: string;
  per100g: WorkerNutritionFacts;
  confidence: number;
  sources: Array<{
    url: string;
    title: string;
    sourceType: "official" | "public" | "similar" | "estimate";
    matchType: "exact" | "similar";
  }>;
}

export interface WorkerAiProvider {
  analyzeMeal(input: { imageKey: string }): Promise<WorkerMealAnalysis>;
  lookupNutrition(input: {
    name: string;
    productName?: string;
  }): Promise<WorkerNutritionLookupResult>;
  explainRecommendation(input: {
    candidateName: string;
    topFactors: string[];
  }): Promise<string>;
  proxyImageEdit(input: {
    imageKey: string;
    style: "natural" | "editorial";
  }): Promise<Response>;
}

const workerSourceType = (
  source: NutritionSource,
): "official" | "public" | "similar" | "estimate" => {
  switch (source.sourceType) {
    case "manufacturer":
    case "restaurant":
      return "official";
    case "government":
      return "public";
    case "similar_food":
      return "similar";
    default:
      return "estimate";
  }
};

const nutritionFacts = (
  item: NutritionLookupItem,
): WorkerNutritionFacts => ({
  kcal: item.per100g.caloriesKcal,
  proteinG: item.per100g.proteinG,
  fatG: item.per100g.fatG,
  carbsG: item.per100g.carbsG,
  saltG: item.per100g.saltG,
  fiberG: item.per100g.fiberG,
});

const workerLookupResult = (
  item: NutritionLookupItem,
): WorkerNutritionLookupResult => ({
  normalizedName: item.normalizedName,
  per100g: nutritionFacts(item),
  confidence: item.confidence,
  sources: item.sources.map((source) => ({
    url: source.url,
    title: source.title,
    sourceType: workerSourceType(source),
    matchType:
      item.matchType === "exact_product" || item.matchType === "exact_food"
        ? "exact"
        : "similar",
  })),
});

const toBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 32_768;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)),
    );
  }
  return btoa(binary);
};

export class AzureCloudflareAiProvider implements WorkerAiProvider {
  readonly azure: AzureAiOperations;
  readonly images: CloudflareImageBucket;

  constructor(azure: AzureAiOperations, images: CloudflareImageBucket) {
    this.azure = azure;
    this.images = images;
  }

  async analyzeMeal(input: {
    imageKey: string;
  }): Promise<WorkerMealAnalysis> {
    const image = await this.requireImage(input.imageKey);
    const bytes = await image.arrayBuffer();
    const mime = image.httpMetadata?.contentType || "image/jpeg";
    const visual = await this.azure.analyzeMeal({
      imageUrl: `data:${mime};base64,${toBase64(bytes)}`,
      locale: "ja-JP",
    });
    const visibleItems = visual.items.slice(0, 5);
    const nutrition = await this.azure.lookupNutrition({
      items: visibleItems.map((item) => ({
        name: item.name,
        grams: item.estimatedGrams,
      })),
      country: "JP",
    });
    return this.mergeAnalysis(visual, nutrition.items);
  }

  async lookupNutrition(input: {
    name: string;
    productName?: string;
  }): Promise<WorkerNutritionLookupResult> {
    const result = await this.azure.lookupNutrition({
      items: [
        {
          name: input.name,
          ...(input.productName ? { productName: input.productName } : {}),
          grams: 100,
        },
      ],
      country: "JP",
    });
    const first = result.items[0];
    if (!first) {
      throw new AzureAiError({
        code: "AZURE_BAD_RESPONSE",
        message: "Azure nutrition lookup returned no item",
      });
    }
    return workerLookupResult(first);
  }

  async explainRecommendation(input: {
    candidateName: string;
    topFactors: string[];
  }): Promise<string> {
    return this.azure.explainRecommendation({
      candidates: [
        {
          id: "selected",
          name: input.candidateName,
          score: 100,
          scoreBreakdown: {
            taste: 25,
            nutrition: 25,
            distance: 20,
            timeFit: 20,
            novelty: 10,
          },
          tags: input.topFactors,
        },
      ],
      tasteSummary: input.topFactors,
      nutritionGaps: [],
      mealTime: "current",
    });
  }

  async proxyImageEdit(input: {
    imageKey: string;
    style: "natural" | "editorial";
  }): Promise<Response> {
    const image = await this.requireImage(input.imageKey);
    const bytes = await image.arrayBuffer();
    const mime = image.httpMetadata?.contentType || "image/jpeg";
    return this.azure.proxyImageEdit({
      image: new Blob([bytes], { type: mime }),
      filename: input.imageKey.split("/").at(-1) || "meal.jpg",
      style: input.style,
    });
  }

  private async requireImage(key: string): Promise<CloudflareImageObject> {
    const image = await this.images.get(key);
    if (!image) {
      throw new AzureAiError({
        code: "INVALID_INPUT",
        message: "Meal image was not found in R2",
      });
    }
    return image;
  }

  private mergeAnalysis(
    visual: AzureMealAnalysis,
    nutrition: NutritionLookupItem[],
  ): WorkerMealAnalysis {
    return {
      mealTitle: visual.mealTitle,
      items: visual.items.slice(0, 5).map((item, index) => {
        const matched = nutrition[index];
        if (!matched) {
          throw new AzureAiError({
            code: "AZURE_BAD_RESPONSE",
            message: "Azure nutrition lookup item count did not match analysis",
          });
        }
        return {
          name: item.name,
          ingredients: item.ingredients,
          estimatedGrams: item.estimatedGrams,
          confidence: Math.min(item.confidence, matched.confidence),
          alternatives: item.alternatives,
          nutrition: nutritionFacts(matched),
          tags: item.tags,
        };
      }),
      visibleEvidence: visual.visibleEvidence,
      warnings: visual.warnings,
      confidence: visual.overallConfidence,
    };
  }
}
