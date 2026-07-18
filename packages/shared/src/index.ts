import { z } from "zod";

export const NutritionFactsSchema = z.object({
  kcal: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  fatG: z.number().nonnegative(),
  carbsG: z.number().nonnegative(),
  saltG: z.number().nonnegative(),
  fiberG: z.number().nonnegative(),
});

export const NutritionSourceSchema = z.object({
  title: z.string(),
  url: z.string().url(),
  sourceType: z.enum(["official", "public", "similar", "estimate"]),
  matchType: z.enum(["exact", "close", "estimated"]),
  retrievedAt: z.string(),
});

export const MealItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  ingredients: z.array(z.string()),
  estimatedGrams: z.number().positive(),
  confidence: z.number().min(0).max(1),
  alternatives: z.array(z.string()),
  nutrition: NutritionFactsSchema,
  sources: z.array(NutritionSourceSchema),
  userCorrected: z.boolean().default(false),
});

export const MealAnalysisSchema = z.object({
  mealId: z.string().optional(),
  mealTitle: z.string(),
  items: z.array(MealItemSchema).min(1).max(5),
  visibleEvidence: z.array(z.string()),
  warnings: z.array(z.string()),
  totalNutrition: NutritionFactsSchema,
  confidence: z.number().min(0).max(1),
});

export const TasteFeatureSchema = z.object({
  label: z.string(),
  weight: z.number(),
  evidenceCount: z.number().int().nonnegative(),
});

export const TasteProfileSchema = z.object({
  summary: z.string(),
  features: z.array(TasteFeatureSchema),
});

export const RecommendationSchema = z.object({
  id: z.string(),
  dishName: z.string(),
  shopName: z.string(),
  area: z.string(),
  walkMinutes: z.number().int().nonnegative(),
  score: z.number().min(0).max(100),
  reason: z.string(),
  tags: z.array(z.string()),
  breakdown: z.object({
    taste: z.number(),
    nutrition: z.number(),
    distance: z.number(),
    timing: z.number(),
    novelty: z.number(),
  }),
});

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    retryable: z.boolean(),
    requestId: z.string(),
  }),
});

export type NutritionFacts = z.infer<typeof NutritionFactsSchema>;
export type NutritionSource = z.infer<typeof NutritionSourceSchema>;
export type MealItem = z.infer<typeof MealItemSchema>;
export type MealAnalysis = z.infer<typeof MealAnalysisSchema>;
export type TasteProfile = z.infer<typeof TasteProfileSchema>;
export type Recommendation = z.infer<typeof RecommendationSchema>;
export type ApiError = z.infer<typeof ApiErrorSchema>;

export type MealSaveInput = {
  analysis: MealAnalysis;
  originalImageUrl: string;
  generatedImageUrl?: string;
  imageStyle?: "natural" | "editorial";
  rating: number;
  wouldEatAgain: boolean;
  showInMemories: boolean;
  memo: string;
};
