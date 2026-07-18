import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeFoodName,
  nutritionCacheKey,
  nutritionForGrams,
  rescaleNutrition,
  sumNutrition,
} from '../src/lib/nutrition.ts';

test('100g値を指定量へ換算する', () => {
  assert.deepEqual(
    nutritionForGrams({ kcal: 200, proteinG: 10, fatG: 6, carbsG: 30, saltG: 1, fiberG: 2 }, 150),
    { kcal: 300, proteinG: 15, fatG: 9, carbsG: 45, saltG: 1.5, fiberG: 3 },
  );
});

test('量の修正に合わせて栄養を再計算する', () => {
  assert.equal(rescaleNutrition({ kcal: 300, proteinG: 15, fatG: 9, carbsG: 45, saltG: 1.5, fiberG: 3 }, 150, 200).kcal, 400);
});

test('栄養を合計し小数第一位へ丸める', () => {
  const result = sumNutrition([
    { kcal: 10.04, proteinG: 1.05, fatG: 0, carbsG: 2, saltG: 0.02, fiberG: 0.3 },
    { kcal: 20.04, proteinG: 2.05, fatG: 1, carbsG: 3, saltG: 0.03, fiberG: 0.4 },
  ]);
  assert.deepEqual(result, { kcal: 30, proteinG: 3.2, fatG: 1, carbsG: 5, saltG: 0, fiberG: 0.7 });
});

test('キャッシュ名を正規化し安定したキーを返す', async () => {
  assert.equal(normalizeFoodName('  豚肉　150Ｇ '), '豚肉 150g');
  assert.equal(await nutritionCacheKey('豚肉'), await nutritionCacheKey(' 豚肉　'));
});
