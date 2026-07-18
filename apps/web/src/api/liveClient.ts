import {
  MealAnalysisSchema,
  type MealAnalysis,
  type MealItem,
  type MealSaveInput,
  type NutritionFacts,
  type Recommendation,
  type TasteProfile,
} from "@meshinext/shared";
import type { ApiClient, SavedMeal } from "./types";
import { totalNutrition } from "../lib/nutrition";
import { compressMealImage } from "../lib/image";

const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:8787";
let sessionPromise: Promise<void> | null = null;
const SESSION_KEY = "meshinext_session_token";

function storedSessionToken(): string | null {
  return window.localStorage.getItem(SESSION_KEY);
}

async function ensureSession() {
  if (storedSessionToken()) return;
  if (!sessionPromise) {
    sessionPromise = fetch(`${baseUrl}/api/session`, { method: "POST", credentials: "include" }).then(async (response) => {
      if (!response.ok) throw new Error("セッションを開始できませんでした");
      const session = await response.json() as { sessionToken?: string };
      if (!session.sessionToken) throw new Error("セッショントークンを受け取れませんでした");
      window.localStorage.setItem(SESSION_KEY, session.sessionToken);
    });
  }
  try {
    await sessionPromise;
  } finally {
    sessionPromise = null;
  }
}

async function request<T>(path: string, init?: RequestInit, retry = true): Promise<T> {
  await ensureSession();
  const headers = new Headers(init?.headers);
  const token = storedSessionToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  const response = await fetch(`${baseUrl}${path}`, {
    credentials: "include",
    ...init,
    headers,
  });
  if (response.status === 401 && retry) {
    window.localStorage.removeItem(SESSION_KEY);
    await ensureSession();
    return request<T>(path, init, false);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? "通信に失敗しました。もう一度お試しください。");
  }
  return response.json() as Promise<T>;
}

export const liveApiClient: ApiClient = {
  async analyzeMeal(image) {
    const upload = await request<{ imageKey: string }>("/api/uploads", {
      method: "POST",
      headers: { "content-type": image.type },
      body: image,
    });
    const result = await request<{ mealId: string; analysis: RawAnalysis }>("/api/meals/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ imageKey: upload.imageKey }),
    });
    const stored = await request<{ items: RawStoredItem[] }>(`/api/meals/${result.mealId}`);
    return normalizeAnalysis({ ...result.analysis, items: stored.items }, result.mealId);
  },
  async generateImage(_image, style, mealId) {
    if (!mealId) throw new Error("解析済みの食事が見つかりません");
    const generated = await request<{ data?: Array<{ b64_json?: string }> }>(`/api/meals/${mealId}/generate-image`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ style }),
    });
    const base64 = generated.data?.[0]?.b64_json;
    if (!base64) throw new Error("生成画像を受け取れませんでした");
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const source = new File([bytes], "generated.png", { type: "image/png" });
    const compressed = await compressMealImage(source);
    const blob = compressed.file;
    await request(`/api/meals/${mealId}/generated-image`, {
      method: "POST",
      headers: { "content-type": blob.type, "x-image-style": style },
      body: blob,
    });
    return compressed.previewUrl;
  },
  async saveMeal(input: MealSaveInput) {
    const mealId = input.analysis.mealId;
    if (!mealId) throw new Error("保存する食事IDがありません");
    await request(`/api/meals/${mealId}/recalculate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        items: input.analysis.items.map((item) => ({ id: item.id, name: item.name, grams: item.estimatedGrams })),
      }),
    });
    const result = await request<{ meal: RawStoredMeal }>(`/api/meals/${mealId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        rating: input.rating,
        wouldEatAgain: input.wouldEatAgain,
        showInMemories: input.showInMemories,
        memo: input.memo,
      }),
    });
    return { ...input, id: String(result.meal.id), savedAt: result.meal.eatenAt };
  },
  async listMeals() {
    const result = await request<{ meals: RawStoredMeal[] }>("/api/meals");
    return result.meals.map(storedMealToSavedMeal);
  },
  async getTasteProfile() {
    const raw = await request<{ summary: string; features: Array<{ feature: string; weight: number; evidenceCount: number }> }>("/api/taste-profile");
    return {
      summary: raw.summary,
      features: raw.features.map((item) => ({ label: item.feature, weight: item.weight, evidenceCount: item.evidenceCount })),
    } satisfies TasteProfile;
  },
  async getRecommendations(area) {
    const result = await request<{ recommendations: RawRecommendation[] }>("/api/recommendations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    return result.recommendations.slice(0, 3).map((item, index) => normalizeRecommendation(item, area, index));
  },
};

type RawAnalysis = {
  mealTitle: string;
  items: Array<Partial<MealItem> & { name: string; estimatedGrams: number; confidence: number }>;
  visibleEvidence?: string[];
  warnings?: string[];
  confidence?: number;
  overallConfidence?: number;
};

type RawStoredMeal = {
  id: string;
  title: string;
  eatenAt: string;
  originalImageKey?: string | null;
  generatedImageKey?: string | null;
  imageStyle?: "natural" | "editorial" | null;
  rating?: number | null;
  wouldEatAgain?: boolean;
  showInMemories?: boolean;
  memo?: string | null;
  nutrition?: NutritionFacts;
  analysisConfidence?: number;
};

type RawStoredItem = Partial<MealItem> & {
  id: string;
  name: string;
  estimatedGrams: number;
  confidence: number;
};

type RawRecommendation = {
  id: string;
  name: string;
  tags?: string[];
  score: number;
  distanceMeters?: number;
  reason: string;
  scoreBreakdown: { taste: number; nutrition: number; distance: number; timeFit: number; novelty: number };
};

const fallbackNutrition: NutritionFacts = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0, saltG: 0, fiberG: 0 };
const fallbackSource = {
  title: "日本食品標準成分表（デモ参照）",
  url: "https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html",
  sourceType: "public" as const,
  matchType: "close" as const,
  retrievedAt: new Date().toISOString().slice(0, 10),
};

function normalizeAnalysis(raw: RawAnalysis, mealId: string): MealAnalysis {
  const items: MealItem[] = raw.items.map((item, index) => ({
    id: item.id ?? `${mealId}-item-${index}`,
    name: item.name,
    ingredients: item.ingredients ?? [],
    estimatedGrams: item.estimatedGrams,
    confidence: item.confidence,
    alternatives: item.alternatives ?? [],
    nutrition: item.nutrition ?? fallbackNutrition,
    sources: item.sources?.length ? item.sources : [fallbackSource],
    userCorrected: item.userCorrected ?? false,
  }));
  return MealAnalysisSchema.parse({
    mealId,
    mealTitle: raw.mealTitle,
    items,
    visibleEvidence: raw.visibleEvidence ?? [],
    warnings: raw.warnings ?? [],
    totalNutrition: totalNutrition(items),
    confidence: raw.confidence ?? raw.overallConfidence ?? average(items.map((item) => item.confidence)),
  });
}

function storedMealToSavedMeal(meal: RawStoredMeal): SavedMeal {
  const nutrition = meal.nutrition ?? fallbackNutrition;
  const imageKey = meal.generatedImageKey || meal.originalImageKey;
  return {
    id: meal.id,
    savedAt: meal.eatenAt,
    analysis: {
      mealId: meal.id,
      mealTitle: meal.title,
      items: [{ id: `${meal.id}-summary`, name: meal.title, ingredients: [], estimatedGrams: 1, confidence: meal.analysisConfidence ?? 0.5, alternatives: [], nutrition, sources: [fallbackSource], userCorrected: false }],
      visibleEvidence: [], warnings: [], totalNutrition: nutrition, confidence: meal.analysisConfidence ?? 0.5,
    },
    originalImageUrl: meal.originalImageKey ? imageUrl(meal.originalImageKey) : "",
    generatedImageUrl: imageKey ? imageUrl(imageKey) : undefined,
    imageStyle: meal.imageStyle ?? undefined,
    rating: meal.rating ?? 3,
    wouldEatAgain: meal.wouldEatAgain ?? false,
    showInMemories: meal.showInMemories ?? false,
    memo: meal.memo ?? "",
  };
}

function normalizeRecommendation(item: RawRecommendation, area: string, index: number): Recommendation {
  return {
    id: item.id,
    dishName: item.name,
    shopName: ["PHO STAND 23", "日々ごはん", "ソウル食堂"][index] ?? "近くのお店",
    area,
    walkMinutes: Math.max(1, Math.round((item.distanceMeters ?? 600) / 80)),
    score: toPercent(item.score),
    reason: item.reason,
    tags: item.tags?.slice(0, 3) ?? [],
    breakdown: {
      taste: toPercent(item.scoreBreakdown.taste),
      nutrition: toPercent(item.scoreBreakdown.nutrition),
      distance: toPercent(item.scoreBreakdown.distance),
      timing: toPercent(item.scoreBreakdown.timeFit),
      novelty: toPercent(item.scoreBreakdown.novelty),
    },
  };
}

function toPercent(value: number): number {
  return Math.round(Math.max(0, Math.min(100, value <= 1 ? value * 100 : value)));
}

function imageUrl(key: string) {
  return `${baseUrl}/api/images/${key}`;
}

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0.5;
}
