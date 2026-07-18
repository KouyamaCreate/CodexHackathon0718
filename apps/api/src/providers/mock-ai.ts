import type { AiProvider, MealAnalysis } from '../types';

const MOCK_ANALYSIS: MealAnalysis = {
  mealTitle: '豚の生姜焼き定食',
  confidence: 0.82,
  visibleEvidence: ['薄切り肉', '茶色いタレ', '千切りキャベツ', '白いご飯'],
  warnings: ['油と調味料の量は写真だけでは判断困難です'],
  items: [
    {
      name: '豚の生姜焼き',
      ingredients: ['豚肉', '玉ねぎ', '生姜だれ'],
      estimatedGrams: 150,
      confidence: 0.82,
      alternatives: ['鶏の照り焼き', '豚の味噌焼き'],
      nutrition: { kcal: 360, proteinG: 24, fatG: 22, carbsG: 12, saltG: 2.1, fiberG: 1.1 },
      tags: ['和食', '肉', '焼く', '濃い'],
    },
    {
      name: 'ご飯',
      ingredients: ['米'],
      estimatedGrams: 180,
      confidence: 0.96,
      alternatives: [],
      nutrition: { kcal: 281, proteinG: 4.5, fatG: 0.5, carbsG: 66.8, saltG: 0, fiberG: 0.5 },
      tags: ['和食', '米'],
    },
    {
      name: '千切りキャベツ',
      ingredients: ['キャベツ'],
      estimatedGrams: 60,
      confidence: 0.91,
      alternatives: ['レタス'],
      nutrition: { kcal: 14, proteinG: 0.8, fatG: 0.1, carbsG: 3.1, saltG: 0, fiberG: 1.1 },
      tags: ['野菜', '生', 'あっさり'],
    },
  ],
};

export class MockAiProvider implements AiProvider {
  async analyzeMeal(): Promise<MealAnalysis> {
    return structuredClone(MOCK_ANALYSIS);
  }
}
