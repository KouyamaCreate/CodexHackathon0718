import { AzureAiError, errorCodeForStatus } from "./errors.ts";
import {
  imageEditPrompt,
  MEAL_ANALYSIS_PROMPT,
  NUTRITION_LOOKUP_PROMPT,
  RECOMMENDATION_PROMPT,
} from "./prompts.ts";
import {
  extractOutputText,
  extractUrlCitations,
  parseJsonOutput,
  responseRequestId,
  validateMealAnalysis,
  validateNutritionLookup,
} from "./response-parser.ts";
import {
  mealAnalysisJsonSchema,
  nutritionLookupJsonSchema,
  structuredTextFormat,
} from "./schemas.ts";
import type { AzureAiConfig } from "./config.ts";
import type {
  AiProvider,
  AnalyzeMealInput,
  AzureHealthStatus,
  ImageEditInput,
  MealAnalysis,
  NutritionLookupInput,
  NutritionLookupResult,
  NutritionSource,
  RecommendationInput,
  WebSearchStatus,
} from "./types.ts";

const MAX_JSON_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_ERROR_BODY_BYTES = 4 * 1024;

export interface AzureAiProviderOptions {
  fetch?: typeof fetch;
  sleep?: (milliseconds: number) => Promise<void>;
  now?: () => Date;
}

interface JsonResponse {
  body: unknown;
  headers: Headers;
}

const defaultSleep = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });

const isSupportedImageUrl = (imageUrl: string): boolean =>
  imageUrl.startsWith("data:image/") || imageUrl.startsWith("https://");

const safeErrorMessage = async (response: Response): Promise<string> => {
  try {
    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (contentLength > MAX_ERROR_BODY_BYTES) {
      return `Azure request failed with HTTP ${response.status}`;
    }
    const text = (await response.text()).slice(0, MAX_ERROR_BODY_BYTES);
    try {
      const parsed = JSON.parse(text) as {
        error?: { message?: unknown; code?: unknown };
      };
      if (typeof parsed.error?.message === "string") {
        return parsed.error.message.slice(0, 300);
      }
    } catch {
      // The generic status-only message below avoids leaking an HTML error body.
    }
  } catch {
    // Ignore body parsing errors and return a safe generic message.
  }
  return `Azure request failed with HTTP ${response.status}`;
};

const retryDelayMs = (response: Response, attempt: number): number => {
  const retryAfter = response.headers.get("retry-after");
  const retryAfterSeconds = retryAfter ? Number.parseFloat(retryAfter) : NaN;
  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0) {
    return Math.min(retryAfterSeconds * 1000, 5_000);
  }
  return Math.min(250 * 2 ** attempt, 2_000);
};

const uniqueSources = (
  modelSources: NutritionSource[],
  citations: NutritionSource[],
  retrievedAt: string,
): NutritionSource[] => {
  const sources = new Map<string, NutritionSource>();
  for (const source of [...modelSources, ...citations]) {
    if (!source.url.startsWith("https://")) {
      continue;
    }
    sources.set(source.url, {
      ...source,
      retrievedAt,
    });
  }
  return [...sources.values()];
};

export class AzureAiProvider implements AiProvider {
  readonly config: AzureAiConfig;
  readonly fetchImplementation: typeof fetch;
  readonly sleep: (milliseconds: number) => Promise<void>;
  readonly now: () => Date;

  constructor(config: AzureAiConfig, options: AzureAiProviderOptions = {}) {
    this.config = config;
    this.fetchImplementation = options.fetch ?? fetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? (() => new Date());
  }

  async analyzeMeal(input: AnalyzeMealInput): Promise<MealAnalysis> {
    if (!isSupportedImageUrl(input.imageUrl)) {
      throw new AzureAiError({
        code: "INVALID_INPUT",
        message: "Meal image must be an HTTPS URL or an image data URI",
      });
    }
    const locale = input.locale?.trim() || "ja-JP";
    const context = input.context?.trim();
    const userPrompt = [
      `Locale: ${locale}`,
      "Analyze this original meal photo.",
      context ? `User context: ${context}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const response = await this.postResponse({
      model: this.config.textDeployment,
      store: false,
      max_output_tokens: 4_000,
      instructions: MEAL_ANALYSIS_PROMPT,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: userPrompt },
            {
              type: "input_image",
              image_url: input.imageUrl,
              detail: input.detail ?? "auto",
            },
          ],
        },
      ],
      text: structuredTextFormat("meal_analysis", mealAnalysisJsonSchema),
    });

    return validateMealAnalysis(parseJsonOutput<MealAnalysis>(response.body));
  }

  async lookupNutrition(
    input: NutritionLookupInput,
  ): Promise<NutritionLookupResult> {
    if (input.items.length < 1 || input.items.length > 8) {
      throw new AzureAiError({
        code: "INVALID_INPUT",
        message: "Nutrition lookup requires between 1 and 8 items",
      });
    }
    const retrievedAt = input.retrievedAt ?? this.now().toISOString();
    const lookupItems = input.items.map((item) => ({
      name: item.name,
      ...(item.productName ? { productName: item.productName } : {}),
      grams: item.grams,
    }));

    const response = await this.postResponse({
      model: this.config.textDeployment,
      store: false,
      reasoning: { effort: "low" },
      max_output_tokens: 5_000,
      instructions: NUTRITION_LOOKUP_PROMPT,
      tools: [{ type: this.config.webSearchTool }],
      tool_choice: "auto",
      input: JSON.stringify({
        country: input.country ?? "JP",
        retrievedAt,
        items: lookupItems,
      }),
      text: structuredTextFormat(
        "nutrition_lookup",
        nutritionLookupJsonSchema,
      ),
    });

    const modelResult = parseJsonOutput<{
      items: NutritionLookupResult["items"];
    }>(response.body);
    const citations = extractUrlCitations(response.body);
    const items = modelResult.items.map((item) => ({
      ...item,
      sources: uniqueSources(item.sources, citations, retrievedAt),
    }));
    const result: NutritionLookupResult = {
      items,
      searchedWeb: this.responseUsedWebSearch(response.body),
      citations: uniqueSources([], citations, retrievedAt),
    };
    return validateNutritionLookup(result, input.items.length);
  }

  async explainRecommendation(input: RecommendationInput): Promise<string> {
    if (input.candidates.length < 1) {
      throw new AzureAiError({
        code: "INVALID_INPUT",
        message: "Recommendation explanation requires at least one candidate",
      });
    }
    const response = await this.postResponse({
      model: this.config.textDeployment,
      store: false,
      max_output_tokens: 300,
      instructions: RECOMMENDATION_PROMPT,
      input: JSON.stringify(input),
    });
    return extractOutputText(response.body);
  }

  async proxyImageEdit(input: ImageEditInput): Promise<Response> {
    const deployment = this.config.imageDeployment;
    if (!deployment) {
      throw new AzureAiError({
        code: "CONFIGURATION_ERROR",
        message: "AZURE_OPENAI_IMAGE_DEPLOYMENT is not configured",
      });
    }
    if (!input.image.type.startsWith("image/")) {
      throw new AzureAiError({
        code: "INVALID_INPUT",
        message: "Image edit input must use an image MIME type",
      });
    }

    const form = new FormData();
    form.append("image[]", input.image, input.filename);
    form.append(
      "prompt",
      input.promptOverride?.trim() || imageEditPrompt(input.style),
    );
    form.append("model", deployment);
    form.append("size", input.size ?? "1024x1024");
    form.append("n", "1");
    form.append("quality", input.quality ?? "medium");
    if (input.userId) {
      form.append("user", input.userId);
    }

    const url =
      `${this.config.endpoint}/openai/deployments/` +
      `${encodeURIComponent(deployment)}/images/edits?api-version=` +
      encodeURIComponent(this.config.imageApiVersion);
    return this.fetchWithPolicy(url, {
      method: "POST",
      headers: {
        "api-key": this.config.apiKey,
      },
      body: form,
    });
  }

  async healthCheck(): Promise<AzureHealthStatus> {
    const response = await this.postResponse({
      model: this.config.textDeployment,
      store: false,
      max_output_tokens: 20,
      input: "Reply with exactly OK.",
    });
    const text = extractOutputText(response.body).trim().toUpperCase();
    const requestId = responseRequestId(response.headers);
    return {
      text: {
        ok: text.includes("OK"),
        deployment: this.config.textDeployment,
        ...(requestId ? { requestId } : {}),
      },
      image: {
        configured: Boolean(this.config.imageDeployment),
        ...(this.config.imageDeployment
          ? { deployment: this.config.imageDeployment }
          : {}),
      },
      webSearchTool: this.config.webSearchTool,
    };
  }

  async checkWebSearch(): Promise<WebSearchStatus> {
    const response = await this.postResponse({
      model: this.config.textDeployment,
      store: false,
      max_output_tokens: 300,
      tools: [{ type: this.config.webSearchTool }],
      tool_choice: "required",
      input:
        "Find one official Japanese government source about the Standard Tables of Food Composition in Japan. Return its title and URL.",
    });
    const requestId = responseRequestId(response.headers);
    const citations = extractUrlCitations(response.body);
    const usedTool = this.responseUsedWebSearch(response.body);
    return {
      ok: usedTool && citations.length > 0,
      usedTool,
      citationCount: citations.length,
      ...(requestId ? { requestId } : {}),
    };
  }

  private async postResponse(payload: object): Promise<JsonResponse> {
    const response = await this.fetchWithPolicy(
      `${this.config.endpoint}/openai/v1/responses`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": this.config.apiKey,
        },
        body: JSON.stringify(payload),
      },
    );
    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (contentLength > MAX_JSON_RESPONSE_BYTES) {
      await response.body?.cancel();
      const requestId = responseRequestId(response.headers);
      throw new AzureAiError({
        code: "AZURE_BAD_RESPONSE",
        message: "Azure JSON response exceeded the allowed size",
        status: response.status,
        ...(requestId ? { requestId } : {}),
      });
    }
    try {
      const body: unknown = await response.json();
      return { body, headers: response.headers };
    } catch (error) {
      const requestId = responseRequestId(response.headers);
      throw new AzureAiError({
        code: "AZURE_BAD_RESPONSE",
        message: "Azure returned invalid JSON",
        status: response.status,
        ...(requestId ? { requestId } : {}),
        cause: error,
      });
    }
  }

  private async fetchWithPolicy(
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    for (let attempt = 0; attempt <= this.config.maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
      try {
        const response = await this.fetchImplementation(url, {
          ...init,
          signal: controller.signal,
        });
        if (response.ok) {
          return response;
        }
        const statusInfo = errorCodeForStatus(response.status);
        if (statusInfo.retryable && attempt < this.config.maxRetries) {
          const delay = retryDelayMs(response, attempt);
          await response.body?.cancel();
          await this.sleep(delay);
          continue;
        }
        const message = await safeErrorMessage(response);
        const requestId = responseRequestId(response.headers);
        throw new AzureAiError({
          ...statusInfo,
          message,
          status: response.status,
          ...(requestId ? { requestId } : {}),
        });
      } catch (error) {
        if (error instanceof AzureAiError) {
          throw error;
        }
        if (
          error instanceof DOMException &&
          (error.name === "AbortError" || controller.signal.aborted)
        ) {
          throw new AzureAiError({
            code: "AZURE_TIMEOUT",
            message: "Azure request timed out",
            retryable: true,
            cause: error,
          });
        }
        if (attempt < this.config.maxRetries) {
          await this.sleep(Math.min(250 * 2 ** attempt, 2_000));
          continue;
        }
        throw new AzureAiError({
          code: "AZURE_UNAVAILABLE",
          message: "Azure request failed",
          retryable: true,
          cause: error,
        });
      } finally {
        clearTimeout(timeout);
      }
    }
    throw new AzureAiError({
      code: "AZURE_UNAVAILABLE",
      message: "Azure request failed after retries",
      retryable: true,
    });
  }

  private responseUsedWebSearch(response: unknown): boolean {
    if (typeof response !== "object" || response === null) {
      return false;
    }
    const output = Reflect.get(response, "output");
    return (
      Array.isArray(output) &&
      output.some(
        (item) =>
          typeof item === "object" &&
          item !== null &&
          Reflect.get(item, "type") === "web_search_call",
      )
    );
  }
}
