export type NutritionVector = {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG: number;
};

export const EMPTY_NUTRITION: NutritionVector = {
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  saltG: 0,
  fiberG: 0,
};

export function nutritionForGrams(per100g: NutritionVector, grams: number): NutritionVector {
  const factor = Math.max(0, grams) / 100;
  return mapNutrition(per100g, (value) => round(value * factor));
}

export function rescaleNutrition(
  current: NutritionVector,
  currentGrams: number,
  nextGrams: number,
): NutritionVector {
  if (currentGrams <= 0) return { ...EMPTY_NUTRITION };
  const factor = Math.max(0, nextGrams) / currentGrams;
  return mapNutrition(current, (value) => round(value * factor));
}

export function sumNutrition(items: NutritionVector[]): NutritionVector {
  return items.reduce<NutritionVector>((sum, item) => ({
    kcal: round(sum.kcal + finite(item.kcal)),
    proteinG: round(sum.proteinG + finite(item.proteinG)),
    fatG: round(sum.fatG + finite(item.fatG)),
    carbsG: round(sum.carbsG + finite(item.carbsG)),
    saltG: round(sum.saltG + finite(item.saltG)),
    fiberG: round(sum.fiberG + finite(item.fiberG)),
  }), { ...EMPTY_NUTRITION });
}

export function normalizeFoodName(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('ja-JP')
    .replace(/[\s\u3000]+/g, ' ')
    .replace(/[、,，]+/g, ',');
}

export async function nutritionCacheKey(name: string, product = '', unit = '100g'): Promise<string> {
  const input = [normalizeFoodName(name), normalizeFoodName(product), normalizeFoodName(unit)].join('|');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function mapNutrition(
  nutrition: NutritionVector,
  map: (value: number) => number,
): NutritionVector {
  return {
    kcal: map(finite(nutrition.kcal)),
    proteinG: map(finite(nutrition.proteinG)),
    fatG: map(finite(nutrition.fatG)),
    carbsG: map(finite(nutrition.carbsG)),
    saltG: map(finite(nutrition.saltG)),
    fiberG: map(finite(nutrition.fiberG)),
  };
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
