import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validateMealAnalysis } from "../src/response-parser.ts";
import type { MealAnalysis } from "../src/types.ts";

const fixture = (relativePath: string): unknown =>
  JSON.parse(
    readFileSync(new URL(`../../../${relativePath}`, import.meta.url), "utf8"),
  ) as unknown;

test("all meal analysis fixtures match the runtime contract", () => {
  for (const name of [
    "ginger-pork",
    "convenience-bento",
    "ramen",
    "curry",
  ]) {
    const analysis = fixture(
      `fixtures/meal-analysis/${name}.json`,
    ) as MealAnalysis;
    assert.doesNotThrow(() => validateMealAnalysis(analysis));
  }
});

test("nutrition seed contains useful bounded demo values", () => {
  const seed = fixture("seed/nutrition-seed.json") as {
    items: Array<{
      facts: Record<string, number>;
      confidence: number;
    }>;
  };
  assert.ok(seed.items.length >= 10);
  for (const item of seed.items) {
    assert.ok(item.confidence >= 0 && item.confidence <= 1);
    assert.ok(item.facts.caloriesKcal !== undefined);
    assert.ok(item.facts.caloriesKcal >= 0);
  }
});

test("restaurant seed contains 15 fictional geolocated candidates", () => {
  const seed = fixture("seed/restaurants-shibuya.json") as {
    fictional: boolean;
    restaurants: Array<{ id: string; lat: number; lng: number }>;
  };
  assert.equal(seed.fictional, true);
  assert.equal(seed.restaurants.length, 15);
  assert.equal(new Set(seed.restaurants.map((item) => item.id)).size, 15);
});

