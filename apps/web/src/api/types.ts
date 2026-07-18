import type { MealAnalysis, MealSaveInput, Recommendation, TasteProfile } from "@meshinext/shared";

export type SavedMeal = MealSaveInput & { id: string; savedAt: string };

export interface ApiClient {
  analyzeMeal(image: File): Promise<MealAnalysis>;
  generateImage(image: File, style: "natural" | "editorial", mealId?: string): Promise<string>;
  saveMeal(input: MealSaveInput): Promise<SavedMeal>;
  listMeals(): Promise<SavedMeal[]>;
  getTasteProfile(): Promise<TasteProfile>;
  getRecommendations(area: string, position?: GeolocationCoordinates): Promise<Recommendation[]>;
}
