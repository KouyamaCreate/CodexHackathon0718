export type ImageDetail = "low" | "high" | "auto";
export type ImageEditStyle = "natural" | "editorial";
export type ImageQuality = "low" | "medium" | "high";

export interface MealItem {
  name: string;
  ingredients: string[];
  estimatedGrams: number;
  minGrams: number;
  maxGrams: number;
  confidence: number;
  alternatives: string[];
  tags: string[];
}

export interface MealAnalysis {
  mealTitle: string;
  items: MealItem[];
  visibleEvidence: string[];
  warnings: string[];
  overallConfidence: number;
}

export interface NutritionFacts {
  basisGrams: number;
  caloriesKcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG: number;
}

export type NutritionSourceType =
  | "manufacturer"
  | "government"
  | "restaurant"
  | "similar_food"
  | "model_estimate";

export interface NutritionSource {
  url: string;
  title: string;
  sourceType: NutritionSourceType;
  retrievedAt: string;
}

export interface NutritionLookupItem {
  normalizedName: string;
  matchedName: string;
  matchType: "exact_product" | "exact_food" | "similar_food" | "estimate";
  confidence: number;
  per100g: NutritionFacts;
  sources: NutritionSource[];
  notes: string[];
}

export interface NutritionLookupInput {
  items: Array<{
    name: string;
    productName?: string;
    grams: number;
  }>;
  country?: string;
  retrievedAt?: string;
}

export interface NutritionLookupResult {
  items: NutritionLookupItem[];
  searchedWeb: boolean;
  citations: NutritionSource[];
}

export interface AnalyzeMealInput {
  imageUrl: string;
  locale?: string;
  detail?: ImageDetail;
  context?: string;
}

export interface RecommendationCandidate {
  id: string;
  name: string;
  score: number;
  scoreBreakdown: {
    taste: number;
    nutrition: number;
    distance: number;
    timeFit: number;
    novelty: number;
  };
  distanceMeters?: number;
  tags: string[];
}

export interface RecommendationInput {
  candidates: RecommendationCandidate[];
  tasteSummary: string[];
  nutritionGaps: string[];
  mealTime: string;
  coarseArea?: string;
}

export interface ImageEditInput {
  image: Blob;
  filename: string;
  style: ImageEditStyle;
  promptOverride?: string;
  quality?: ImageQuality;
  size?: string;
  userId?: string;
}

export interface AzureHealthStatus {
  text: {
    ok: boolean;
    deployment: string;
    requestId?: string;
  };
  image: {
    configured: boolean;
    deployment?: string;
  };
  webSearchTool: string;
}

export interface WebSearchStatus {
  ok: boolean;
  usedTool: boolean;
  citationCount: number;
  requestId?: string;
}

export interface AiProvider {
  analyzeMeal(input: AnalyzeMealInput): Promise<MealAnalysis>;
  lookupNutrition(input: NutritionLookupInput): Promise<NutritionLookupResult>;
  explainRecommendation(input: RecommendationInput): Promise<string>;
  proxyImageEdit(input: ImageEditInput): Promise<Response>;
}

