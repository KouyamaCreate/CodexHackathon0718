import type { MealItem, NutritionFacts } from "@meshinext/shared";

export const emptyNutrition: NutritionFacts = {
  kcal: 0,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
  saltG: 0,
  fiberG: 0,
};

export function totalNutrition(items: MealItem[]): NutritionFacts {
  const total = items.reduce(
    (total, item) => ({
      kcal: total.kcal + item.nutrition.kcal,
      proteinG: total.proteinG + item.nutrition.proteinG,
      fatG: total.fatG + item.nutrition.fatG,
      carbsG: total.carbsG + item.nutrition.carbsG,
      saltG: total.saltG + item.nutrition.saltG,
      fiberG: total.fiberG + item.nutrition.fiberG,
    }),
    emptyNutrition,
  );
  return {
    kcal: Math.round(total.kcal),
    proteinG: round(total.proteinG),
    fatG: round(total.fatG),
    carbsG: round(total.carbsG),
    saltG: round(total.saltG),
    fiberG: round(total.fiberG),
  };
}

export function scaleItem(item: MealItem, grams: number): MealItem {
  const ratio = grams / item.estimatedGrams;
  return {
    ...item,
    estimatedGrams: grams,
    userCorrected: true,
    nutrition: {
      kcal: Math.round(item.nutrition.kcal * ratio),
      proteinG: round(item.nutrition.proteinG * ratio),
      fatG: round(item.nutrition.fatG * ratio),
      carbsG: round(item.nutrition.carbsG * ratio),
      saltG: round(item.nutrition.saltG * ratio),
      fiberG: round(item.nutrition.fiberG * ratio),
    },
  };
}

const round = (value: number) => Math.round(value * 10) / 10;
