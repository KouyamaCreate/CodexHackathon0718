import { describe, expect, it } from "vitest";
import type { MealItem } from "@meshinext/shared";
import { scaleItem, totalNutrition } from "./nutrition";

const item = (id: string, grams: number, kcal: number, proteinG: number): MealItem => ({
  id,
  name: id,
  ingredients: [],
  estimatedGrams: grams,
  confidence: 0.8,
  alternatives: [],
  nutrition: { kcal, proteinG, fatG: 1, carbsG: 2, saltG: 0.3, fiberG: 0.5 },
  sources: [],
  userCorrected: false,
});

describe("scaleItem", () => {
  it("量の比率に合わせて栄養を再計算する", () => {
    const scaled = scaleItem(item("豚肉", 100, 200, 20), 150);
    expect(scaled.estimatedGrams).toBe(150);
    expect(scaled.nutrition.kcal).toBe(300);
    expect(scaled.nutrition.proteinG).toBe(30);
    expect(scaled.userCorrected).toBe(true);
  });
});

describe("totalNutrition", () => {
  it("複数品目を小数第一位で合計する", () => {
    const total = totalNutrition([item("主菜", 100, 200, 20.04), item("副菜", 80, 60, 3.04)]);
    expect(total).toEqual({ kcal: 260, proteinG: 23.1, fatG: 2, carbsG: 4, saltG: 0.6, fiberG: 1 });
  });
});
