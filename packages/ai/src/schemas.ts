const number = { type: "number" } as const;
const string = { type: "string" } as const;
const stringArray = {
  type: "array",
  items: string,
} as const;

export const mealAnalysisJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    mealTitle: string,
    items: {
      type: "array",
      minItems: 1,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: string,
          ingredients: stringArray,
          estimatedGrams: number,
          minGrams: number,
          maxGrams: number,
          confidence: number,
          alternatives: stringArray,
          tags: stringArray,
        },
        required: [
          "name",
          "ingredients",
          "estimatedGrams",
          "minGrams",
          "maxGrams",
          "confidence",
          "alternatives",
          "tags",
        ],
      },
    },
    visibleEvidence: stringArray,
    warnings: stringArray,
    overallConfidence: number,
  },
  required: [
    "mealTitle",
    "items",
    "visibleEvidence",
    "warnings",
    "overallConfidence",
  ],
} as const;

const nutritionFactsSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    basisGrams: number,
    caloriesKcal: number,
    proteinG: number,
    fatG: number,
    carbsG: number,
    saltG: number,
    fiberG: number,
  },
  required: [
    "basisGrams",
    "caloriesKcal",
    "proteinG",
    "fatG",
    "carbsG",
    "saltG",
    "fiberG",
  ],
} as const;

export const nutritionLookupJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          normalizedName: string,
          matchedName: string,
          matchType: {
            type: "string",
            enum: ["exact_product", "exact_food", "similar_food", "estimate"],
          },
          confidence: number,
          per100g: nutritionFactsSchema,
          sources: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                url: string,
                title: string,
                sourceType: {
                  type: "string",
                  enum: [
                    "manufacturer",
                    "government",
                    "restaurant",
                    "similar_food",
                    "model_estimate",
                  ],
                },
                retrievedAt: string,
              },
              required: ["url", "title", "sourceType", "retrievedAt"],
            },
          },
          notes: stringArray,
        },
        required: [
          "normalizedName",
          "matchedName",
          "matchType",
          "confidence",
          "per100g",
          "sources",
          "notes",
        ],
      },
    },
  },
  required: ["items"],
} as const;

export const structuredTextFormat = (
  name: string,
  schema: object,
): object => ({
  format: {
    type: "json_schema",
    name,
    strict: true,
    schema,
  },
});

