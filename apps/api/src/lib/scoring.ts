import type { NutritionVector } from './nutrition.ts';

export type TasteFeature = { feature: string; weight: number; evidenceCount: number };

export type RecommendationCandidate = {
  id: string;
  name: string;
  tags: string[];
  nutrition: NutritionVector;
  distanceMeters: number;
  mealPeriods: Array<'breakfast' | 'lunch' | 'dinner' | 'late-night'>;
  recentlyEaten?: boolean;
};

export type RecommendationContext = {
  tasteProfile: TasteFeature[];
  nutrientTargets: Partial<NutritionVector>;
  nutrientConsumed: Partial<NutritionVector>;
  mealPeriod: RecommendationCandidate['mealPeriods'][number];
};

export type ScoreBreakdown = {
  taste: number;
  nutrition: number;
  distance: number;
  time: number;
  novelty: number;
  total: number;
};

const WEIGHTS = { taste: 0.35, nutrition: 0.3, distance: 0.15, time: 0.1, novelty: 0.1 };

export function ratingWeight(rating: number): number {
  return [-2, -1, 0, 1, 2][Math.min(5, Math.max(1, Math.round(rating))) - 1];
}

export function recencyMultiplier(eatenAt: string, now = new Date()): number {
  const ageDays = Math.max(0, (now.getTime() - new Date(eatenAt).getTime()) / 86_400_000);
  return Math.max(0.25, Math.exp(-ageDays / 30));
}

export function tasteContribution(rating: number, eatenAt: string, now = new Date()): number {
  return Math.round(ratingWeight(rating) * recencyMultiplier(eatenAt, now) * 1000) / 1000;
}

export function scoreCandidate(
  candidate: RecommendationCandidate,
  context: RecommendationContext,
): ScoreBreakdown {
  const taste = tasteScore(candidate, context.tasteProfile);
  const nutrition = nutritionScore(candidate.nutrition, context.nutrientTargets, context.nutrientConsumed);
  const distance = clamp01(1 - Math.max(0, candidate.distanceMeters) / 3000);
  const time = candidate.mealPeriods.includes(context.mealPeriod) ? 1 : 0.25;
  const novelty = candidate.recentlyEaten ? 0.2 : 1;
  const total = taste * WEIGHTS.taste
    + nutrition * WEIGHTS.nutrition
    + distance * WEIGHTS.distance
    + time * WEIGHTS.time
    + novelty * WEIGHTS.novelty;
  return {
    taste: roundedScore(taste),
    nutrition: roundedScore(nutrition),
    distance: roundedScore(distance),
    time: roundedScore(time),
    novelty: roundedScore(novelty),
    total: roundedScore(total),
  };
}

export function rankCandidates(
  candidates: RecommendationCandidate[],
  context: RecommendationContext,
  limit = 3,
): Array<RecommendationCandidate & { score: number; scoreBreakdown: ScoreBreakdown }> {
  return candidates
    .map((candidate) => {
      const scoreBreakdown = scoreCandidate(candidate, context);
      return { ...candidate, score: scoreBreakdown.total, scoreBreakdown };
    })
    .sort((left, right) => right.score - left.score || left.distanceMeters - right.distanceMeters)
    .slice(0, Math.max(0, limit));
}

function tasteScore(candidate: RecommendationCandidate, profile: TasteFeature[]): number {
  if (profile.length === 0 || candidate.tags.length === 0) return 0.5;
  const weights = new Map(profile.map((entry) => [entry.feature, entry.weight]));
  const matched = candidate.tags.map((tag) => weights.get(tag) ?? 0);
  const mean = matched.reduce((sum, value) => sum + value, 0) / candidate.tags.length;
  return clamp01((mean + 2) / 4);
}

function nutritionScore(
  nutrition: NutritionVector,
  targets: Partial<NutritionVector>,
  consumed: Partial<NutritionVector>,
): number {
  const keys: Array<keyof NutritionVector> = ['proteinG', 'fiberG', 'carbsG'];
  const completion = keys.flatMap((key) => {
    const target = targets[key] ?? 0;
    if (target <= 0) return [];
    const deficit = Math.max(0, target - (consumed[key] ?? 0));
    if (deficit <= 0) return [0.5];
    return [clamp01(nutrition[key] / deficit)];
  });
  if (completion.length === 0) return 0.5;
  const positive = completion.reduce((sum, value) => sum + value, 0) / completion.length;
  const saltPenalty = nutrition.saltG > 3 ? Math.min(0.35, (nutrition.saltG - 3) * 0.08) : 0;
  return clamp01(positive - saltPenalty);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

function roundedScore(value: number): number {
  return Math.round(value * 1000) / 1000;
}
