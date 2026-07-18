import { AzureAiError } from "./errors.ts";
import type {
  MealAnalysis,
  NutritionLookupResult,
  NutritionSource,
} from "./types.ts";

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const outputContent = (response: UnknownRecord): UnknownRecord[] => {
  const output = Array.isArray(response.output) ? response.output : [];
  return output.flatMap((item) => {
    if (!isRecord(item) || !Array.isArray(item.content)) {
      return [];
    }
    return item.content.filter(isRecord);
  });
};

export const extractOutputText = (response: unknown): string => {
  if (!isRecord(response)) {
    throw new AzureAiError({
      code: "AZURE_BAD_RESPONSE",
      message: "Azure returned a non-object response",
    });
  }
  if (typeof response.output_text === "string" && response.output_text.trim()) {
    return response.output_text.trim();
  }
  const text = outputContent(response)
    .map((content) => content.text)
    .filter((value): value is string => typeof value === "string")
    .join("\n")
    .trim();
  if (!text) {
    throw new AzureAiError({
      code: "AZURE_BAD_RESPONSE",
      message: "Azure response did not contain output text",
    });
  }
  return text;
};

const firstJsonObject = (text: string): string => {
  const unfenced = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = unfenced.indexOf("{");
  if (start < 0) {
    throw new AzureAiError({
      code: "AZURE_BAD_RESPONSE",
      message: "Model output did not contain a JSON object",
    });
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < unfenced.length; index += 1) {
    const character = unfenced[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\" && inString) {
      escaped = true;
      continue;
    }
    if (character === '"') {
      inString = !inString;
      continue;
    }
    if (inString) {
      continue;
    }
    if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        return unfenced.slice(start, index + 1);
      }
    }
  }
  throw new AzureAiError({
    code: "AZURE_BAD_RESPONSE",
    message: "Model output contained incomplete JSON",
  });
};

export const parseJsonOutput = <T>(response: unknown): T => {
  const text = extractOutputText(response);
  try {
    return JSON.parse(firstJsonObject(text)) as T;
  } catch (error) {
    if (error instanceof AzureAiError) {
      throw error;
    }
    throw new AzureAiError({
      code: "AZURE_BAD_RESPONSE",
      message: "Model output was not valid JSON",
      cause: error,
    });
  }
};

const assertFiniteRange = (
  value: number,
  minimum: number,
  maximum: number,
  field: string,
): void => {
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw new AzureAiError({
      code: "AZURE_BAD_RESPONSE",
      message: `Model returned invalid ${field}`,
    });
  }
};

export const validateMealAnalysis = (analysis: MealAnalysis): MealAnalysis => {
  if (!analysis.mealTitle?.trim() || !Array.isArray(analysis.items)) {
    throw new AzureAiError({
      code: "AZURE_BAD_RESPONSE",
      message: "Meal analysis is missing required fields",
    });
  }
  if (analysis.items.length < 1 || analysis.items.length > 8) {
    throw new AzureAiError({
      code: "AZURE_BAD_RESPONSE",
      message: "Meal analysis returned an invalid item count",
    });
  }
  assertFiniteRange(
    analysis.overallConfidence,
    0,
    1,
    "overallConfidence",
  );
  for (const item of analysis.items) {
    if (!item.name?.trim()) {
      throw new AzureAiError({
        code: "AZURE_BAD_RESPONSE",
        message: "Meal analysis returned an unnamed item",
      });
    }
    assertFiniteRange(item.estimatedGrams, 0, 10_000, "estimatedGrams");
    assertFiniteRange(item.minGrams, 0, 10_000, "minGrams");
    assertFiniteRange(item.maxGrams, 0, 10_000, "maxGrams");
    assertFiniteRange(item.confidence, 0, 1, "confidence");
    if (
      item.minGrams > item.estimatedGrams ||
      item.estimatedGrams > item.maxGrams
    ) {
      throw new AzureAiError({
        code: "AZURE_BAD_RESPONSE",
        message: "Meal analysis returned an inconsistent portion range",
      });
    }
  }
  return analysis;
};

export const validateNutritionLookup = (
  result: NutritionLookupResult,
  expectedItems: number,
): NutritionLookupResult => {
  if (!Array.isArray(result.items) || result.items.length !== expectedItems) {
    throw new AzureAiError({
      code: "AZURE_BAD_RESPONSE",
      message: "Nutrition lookup returned an unexpected item count",
    });
  }
  for (const item of result.items) {
    assertFiniteRange(item.confidence, 0, 1, "nutrition confidence");
    assertFiniteRange(item.per100g.basisGrams, 100, 100, "basisGrams");
    for (const [key, value] of Object.entries(item.per100g)) {
      if (key !== "basisGrams") {
        assertFiniteRange(value, 0, 100_000, key);
      }
    }
  }
  return result;
};

export const extractUrlCitations = (response: unknown): NutritionSource[] => {
  if (!isRecord(response)) {
    return [];
  }
  const citations = new Map<string, NutritionSource>();
  for (const content of outputContent(response)) {
    const annotations = Array.isArray(content.annotations)
      ? content.annotations
      : [];
    for (const annotation of annotations) {
      if (
        !isRecord(annotation) ||
        annotation.type !== "url_citation" ||
        typeof annotation.url !== "string"
      ) {
        continue;
      }
      const title =
        typeof annotation.title === "string" ? annotation.title : annotation.url;
      citations.set(annotation.url, {
        url: annotation.url,
        title,
        sourceType: "similar_food",
        retrievedAt: new Date().toISOString(),
      });
    }
  }
  return [...citations.values()];
};

export const responseRequestId = (headers: Headers): string | undefined =>
  headers.get("apim-request-id") ??
  headers.get("x-request-id") ??
  headers.get("request-id") ??
  undefined;

