import type {
  AiProvider,
  ImageEditInput,
  MealAnalysis,
  NutritionFacts,
  NutritionLookupInput,
  NutritionLookupResult,
  RecommendationInput,
} from '../types.ts';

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

  async lookupNutrition(input: NutritionLookupInput): Promise<NutritionLookupResult> {
    const normalizedName = input.name.normalize('NFKC').trim();
    const per100g = MOCK_NUTRITION_PER_100G[normalizedName] ?? DEFAULT_NUTRITION_PER_100G;
    return {
      normalizedName,
      per100g: { ...per100g },
      confidence: MOCK_NUTRITION_PER_100G[normalizedName] ? 0.85 : 0.45,
      sources: [{
        url: 'https://www.mext.go.jp/a_menu/syokuhinseibun/mext_01110.html',
        title: '日本食品標準成分表（デモ参照）',
        sourceType: MOCK_NUTRITION_PER_100G[normalizedName] ? 'public' : 'estimate',
        matchType: MOCK_NUTRITION_PER_100G[normalizedName] ? 'exact' : 'similar',
      }],
    };
  }

  async explainRecommendation(input: RecommendationInput): Promise<string> {
    return `${input.topFactors.slice(0, 2).join('うえ、')}ため、${input.candidateName}がおすすめです。`;
  }

  async proxyImageEdit(input: ImageEditInput): Promise<Response> {
    const onePixelPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    return Response.json({
      created: Math.floor(Date.now() / 1000),
      data: [{ b64_json: onePixelPng }],
      mock: true,
      style: input.style,
      sourceImageKey: input.imageKey,
    });
  }
}

const DEFAULT_NUTRITION_PER_100G: NutritionFacts = {
  kcal: 180, proteinG: 10, fatG: 8, carbsG: 16, saltG: 1, fiberG: 1,
};

const MOCK_NUTRITION_PER_100G: Record<string, NutritionFacts> = {
  豚肉: { kcal: 242, proteinG: 18.5, fatG: 18.2, carbsG: 0.2, saltG: 0.1, fiberG: 0 },
  鶏肉: { kcal: 190, proteinG: 19.5, fatG: 11.6, carbsG: 0, saltG: 0.1, fiberG: 0 },
  鶏の照り焼き: { kcal: 220, proteinG: 20, fatG: 12, carbsG: 8, saltG: 1.4, fiberG: 0.4 },
  ご飯: { kcal: 156, proteinG: 2.5, fatG: 0.3, carbsG: 37.1, saltG: 0, fiberG: 0.3 },
  千切りキャベツ: { kcal: 23, proteinG: 1.3, fatG: 0.2, carbsG: 5.2, saltG: 0, fiberG: 1.8 },
};
