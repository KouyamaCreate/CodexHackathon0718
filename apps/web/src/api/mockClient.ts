import type { MealAnalysis, MealSaveInput, Recommendation, TasteProfile } from "@meshinext/shared";
import type { ApiClient, SavedMeal } from "./types";

const STORAGE_KEY = "meshinext-demo-meals";

const demoAnalysis: MealAnalysis = {
  mealTitle: "豚の生姜焼き定食",
  confidence: 0.86,
  visibleEvidence: ["薄切り肉", "つやのある生姜だれ", "千切りキャベツ", "白ごはん"],
  warnings: ["油と調味料の量は写真だけでは判断が難しいため概算です"],
  totalNutrition: { kcal: 742, proteinG: 31.8, fatG: 25.1, carbsG: 92.6, saltG: 3.4, fiberG: 4.8 },
  items: [
    {
      id: "item-ginger-pork",
      name: "豚の生姜焼き",
      ingredients: ["豚肉", "玉ねぎ", "生姜だれ"],
      estimatedGrams: 150,
      confidence: 0.82,
      alternatives: ["鶏の照り焼き", "豚の味噌焼き"],
      nutrition: { kcal: 418, proteinG: 25.2, fatG: 24.1, carbsG: 19.4, saltG: 2.5, fiberG: 1.1 },
      sources: [
        {
          title: "日本食品標準成分表（八訂）増補2023年",
          url: "https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html",
          sourceType: "public",
          matchType: "close",
          retrievedAt: "2026-07-18",
        },
      ],
      userCorrected: false,
    },
    {
      id: "item-rice",
      name: "白ごはん",
      ingredients: ["うるち米"],
      estimatedGrams: 180,
      confidence: 0.96,
      alternatives: ["雑穀ごはん"],
      nutrition: { kcal: 281, proteinG: 4.5, fatG: 0.5, carbsG: 66.8, saltG: 0, fiberG: 2.7 },
      sources: [
        {
          title: "日本食品標準成分表（八訂）増補2023年",
          url: "https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html",
          sourceType: "public",
          matchType: "exact",
          retrievedAt: "2026-07-18",
        },
      ],
      userCorrected: false,
    },
    {
      id: "item-cabbage",
      name: "千切りキャベツ",
      ingredients: ["キャベツ"],
      estimatedGrams: 60,
      confidence: 0.93,
      alternatives: ["レタス"],
      nutrition: { kcal: 43, proteinG: 2.1, fatG: 0.5, carbsG: 6.4, saltG: 0.9, fiberG: 1 },
      sources: [
        {
          title: "日本食品標準成分表（八訂）増補2023年",
          url: "https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html",
          sourceType: "public",
          matchType: "exact",
          retrievedAt: "2026-07-18",
        },
      ],
      userCorrected: false,
    },
  ],
};

const tasteProfile: TasteProfile = {
  summary: "香ばしく焼いた肉料理と、辛さのある麺料理が好み。最近は野菜と食物繊維が少なめです。",
  features: [
    { label: "焼きもの", weight: 92, evidenceCount: 8 },
    { label: "辛い", weight: 84, evidenceCount: 6 },
    { label: "鶏料理", weight: 78, evidenceCount: 5 },
    { label: "麺", weight: 71, evidenceCount: 7 },
  ],
};

const recommendations: Recommendation[] = [
  {
    id: "rec-pho",
    dishName: "蒸し鶏の香草フォー",
    shopName: "PHO STAND 23",
    area: "渋谷",
    walkMinutes: 6,
    score: 91,
    reason: "鶏料理と麺の好みに合い、今日不足している野菜と食物繊維を補いやすい一杯です。",
    tags: ["高たんぱく", "野菜", "あっさり"],
    breakdown: { taste: 94, nutrition: 92, distance: 88, timing: 90, novelty: 79 },
  },
  {
    id: "rec-fish",
    dishName: "鯖の塩焼きと玄米定食",
    shopName: "日々ごはん",
    area: "渋谷",
    walkMinutes: 8,
    score: 86,
    reason: "脂質を抑えながら魚の良質な脂と食物繊維を足せます。焼きもの好きにも自然につながります。",
    tags: ["魚", "食物繊維", "定食"],
    breakdown: { taste: 82, nutrition: 96, distance: 80, timing: 88, novelty: 84 },
  },
  {
    id: "rec-bibimbap",
    dishName: "五色野菜の石焼ビビンバ",
    shopName: "ソウル食堂",
    area: "渋谷",
    walkMinutes: 11,
    score: 82,
    reason: "辛い味の好みを満たしつつ、複数の野菜を一度に取れる新しい選択肢です。",
    tags: ["ピリ辛", "野菜5種", "新規性"],
    breakdown: { taste: 90, nutrition: 84, distance: 69, timing: 86, novelty: 91 },
  },
];

export const mockApiClient: ApiClient = {
  async analyzeMeal() {
    await delay(1400);
    return structuredClone(demoAnalysis);
  },
  async generateImage(image, style) {
    await delay(style === "natural" ? 1200 : 1800);
    return URL.createObjectURL(image);
  },
  async saveMeal(input: MealSaveInput) {
    await delay(550);
    const meal: SavedMeal = { ...input, id: crypto.randomUUID(), savedAt: new Date().toISOString() };
    const previous = loadMeals();
    localStorage.setItem(STORAGE_KEY, JSON.stringify([meal, ...previous].slice(0, 12)));
    return meal;
  },
  async listMeals() {
    return loadMeals();
  },
  async getTasteProfile() {
    return tasteProfile;
  },
  async getRecommendations(area) {
    await delay(650);
    return recommendations.map((recommendation) => ({ ...recommendation, area }));
  },
};

function loadMeals(): SavedMeal[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as SavedMeal[];
  } catch {
    return [];
  }
}

const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

