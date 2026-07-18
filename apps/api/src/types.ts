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

export interface AiProvider {
  analyzeMeal(input: AnalyzeMealInput): Promise<MealAnalysis>;
}

export type Bindings = {
  DB: D1Database;
  IMAGES: R2Bucket;
  SESSION_SIGNING_SECRET: string;
  ALLOWED_ORIGINS?: string;
  AI_PROVIDER?: 'mock' | 'azure';
  MAX_UPLOAD_BYTES?: string;
  MAX_UPLOADS_PER_SESSION?: string;
  MAX_GENERATED_IMAGES_PER_SESSION?: string;
  MAX_TEXT_CALLS_PER_SESSION?: string;
  MAX_TEXT_CALLS_GLOBAL?: string;
};

export type Variables = {
  requestId: string;
  sessionId?: string;
};
