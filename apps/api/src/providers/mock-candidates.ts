import type { RecommendationCandidate } from '../lib/scoring.ts';

export const MOCK_CANDIDATES: RecommendationCandidate[] = [
  {
    id: 'shibuya-pho-ga',
    name: '蒸し鶏フォー',
    tags: ['ベトナム料理', '麺', '鶏肉', '蒸す', 'あっさり'],
    nutrition: { kcal: 430, proteinG: 27, fatG: 8, carbsG: 62, saltG: 2.4, fiberG: 4.2 },
    distanceMeters: 480,
    mealPeriods: ['lunch', 'dinner'],
  },
  {
    id: 'shibuya-grilled-fish',
    name: '焼き魚定食',
    tags: ['和食', '魚', '焼く', '米'],
    nutrition: { kcal: 590, proteinG: 34, fatG: 17, carbsG: 70, saltG: 2.8, fiberG: 5.5 },
    distanceMeters: 720,
    mealPeriods: ['lunch', 'dinner'],
  },
  {
    id: 'shibuya-steamed-chicken',
    name: '蒸し鶏と温野菜',
    tags: ['鶏肉', '蒸す', '野菜', 'あっさり'],
    nutrition: { kcal: 380, proteinG: 38, fatG: 11, carbsG: 31, saltG: 1.6, fiberG: 8.1 },
    distanceMeters: 950,
    mealPeriods: ['lunch', 'dinner'],
  },
  {
    id: 'shibuya-spicy-noodles',
    name: '汁なし担々麺',
    tags: ['中華', '麺', '辛い', '濃い'],
    nutrition: { kcal: 760, proteinG: 25, fatG: 32, carbsG: 88, saltG: 5.2, fiberG: 5.1 },
    distanceMeters: 300,
    mealPeriods: ['lunch', 'dinner', 'late-night'],
    recentlyEaten: true,
  },
];
