import {
  MealAnalysisSchema,
  RecommendationSchema,
  TasteProfileSchema,
  type MealSaveInput,
} from "@meshinext/shared";
import type { ApiClient, SavedMeal } from "./types";

const baseUrl = import.meta.env.VITE_API_BASE_URL || "http://localhost:8787";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { credentials: "include", ...init });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? "通信に失敗しました。もう一度お試しください。" );
  }
  return response.json() as Promise<T>;
}

export const liveApiClient: ApiClient = {
  async analyzeMeal(image) {
    const form = new FormData();
    form.set("image", image);
    return MealAnalysisSchema.parse(await request("/api/meals/analyze", { method: "POST", body: form }));
  },
  async generateImage(image, style) {
    const form = new FormData();
    form.set("image", image);
    form.set("style", style);
    const blob = await fetch(`${baseUrl}/api/meals/generate-image`, {
      method: "POST",
      credentials: "include",
      body: form,
    }).then((response) => {
      if (!response.ok) throw new Error("写真加工に失敗しました");
      return response.blob();
    });
    return URL.createObjectURL(blob);
  },
  saveMeal(input: MealSaveInput) {
    return request<SavedMeal>("/api/meals", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
  },
  listMeals() {
    return request<SavedMeal[]>("/api/meals");
  },
  async getTasteProfile() {
    return TasteProfileSchema.parse(await request("/api/taste-profile"));
  },
  async getRecommendations(area, position) {
    const result = await request<unknown>("/api/recommendations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ area, latitude: position?.latitude, longitude: position?.longitude }),
    });
    return RecommendationSchema.array().parse(result);
  },
};

