export type NutritionFacts = {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG: number;
};

export type MealItem = {
  id?: string;
  name: string;
  ingredients: string[];
  estimatedGrams: number;
  confidence: number;
  alternatives: string[];
  nutrition: NutritionFacts;
  tags?: string[];
  userCorrected?: boolean;
};

export type MealAnalysis = {
  mealTitle: string;
  items: MealItem[];
  visibleEvidence: string[];
  warnings: string[];
  confidence: number;
};

export type AnalyzeMealInput = {
  imageKey: string;
};

export type NutritionLookupInput = {
  name: string;
  productName?: string;
};

export type NutritionLookupResult = {
  normalizedName: string;
  per100g: NutritionFacts;
  confidence: number;
  sources: Array<{
    url: string;
    title: string;
    sourceType: 'official' | 'public' | 'similar' | 'estimate';
    matchType: 'exact' | 'similar';
  }>;
};

export type RecommendationInput = {
  candidateName: string;
  topFactors: string[];
};

export type ImageEditInput = {
  imageKey: string;
  style: 'natural' | 'editorial';
};

export interface AiProvider {
  analyzeMeal(input: AnalyzeMealInput): Promise<MealAnalysis>;
  lookupNutrition(input: NutritionLookupInput): Promise<NutritionLookupResult>;
  explainRecommendation(input: RecommendationInput): Promise<string>;
  proxyImageEdit(input: ImageEditInput): Promise<Response>;
}

export type Bindings = {
  DB: D1Database;
  IMAGES: R2Bucket;
  SESSION_SIGNING_SECRET?: string;
  ADMIN_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  AI_PROVIDER?: 'mock' | 'azure';
  AZURE_OPENAI_ENDPOINT?: string;
  AZURE_OPENAI_API_KEY?: string;
  AZURE_OPENAI_TEXT_DEPLOYMENT?: string;
  AZURE_OPENAI_DEPLOYMENT?: string;
  AZURE_OPENAI_IMAGE_DEPLOYMENT?: string;
  AZURE_OPENAI_IMAGE_API_VERSION?: string;
  AZURE_WEB_SEARCH_TOOL?: 'web_search' | 'web_search_preview';
  AZURE_OPENAI_TIMEOUT_MS?: string;
  AZURE_OPENAI_MAX_RETRIES?: string;
  MAX_UPLOAD_BYTES?: string;
  MAX_UPLOADS_PER_SESSION?: string;
  MAX_GENERATED_IMAGES_PER_SESSION?: string;
  MAX_TEXT_CALLS_PER_SESSION?: string;
  MAX_TEXT_CALLS_GLOBAL?: string;
  MAX_IMAGE_CALLS_GLOBAL?: string;
};

export type Variables = {
  requestId: string;
  sessionId?: string;
};
