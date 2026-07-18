import assert from 'node:assert/strict';
import test from 'node:test';
import { rankCandidates, ratingWeight, scoreCandidate, tasteContribution } from '../src/lib/scoring.ts';
import { MOCK_CANDIDATES } from '../src/providers/mock-candidates.ts';

const context = {
  tasteProfile: [
    { feature: '鶏肉', weight: 2, evidenceCount: 3 },
    { feature: '蒸す', weight: 1.5, evidenceCount: 2 },
    { feature: '辛い', weight: 1, evidenceCount: 2 },
  ],
  nutrientTargets: { proteinG: 65, fiberG: 20, carbsG: 250 },
  nutrientConsumed: { proteinG: 30, fiberG: 7, carbsG: 160 },
  mealPeriod: 'dinner' as const,
};

test('評価を-2から+2へ変換する', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(ratingWeight), [-2, -1, 0, 1, 2]);
});

test('古い評価ほど寄与を小さくする', () => {
  const now = new Date('2026-07-18T00:00:00Z');
  assert.ok(tasteContribution(5, '2026-07-17T00:00:00Z', now) > tasteContribution(5, '2026-05-01T00:00:00Z', now));
});

test('推薦スコア内訳は0から1に収まる', () => {
  const score = scoreCandidate(MOCK_CANDIDATES[0], context);
  Object.values(score).forEach((value) => assert.ok(value >= 0 && value <= 1));
});

test('不足栄養と好みに合う候補を上位にする', () => {
  const ranked = rankCandidates(MOCK_CANDIDATES, context);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].name, '蒸し鶏と温野菜');
  assert.ok(ranked[0].score >= ranked[1].score);
});
