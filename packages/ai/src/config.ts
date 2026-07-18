export interface AzureAiConfig {
  endpoint: string;
  apiKey: string;
  textDeployment: string;
  imageDeployment?: string;
  imageApiVersion: string;
  webSearchTool: "web_search" | "web_search_preview";
  timeoutMs: number;
  maxRetries: number;
}

export type AzureAiEnvironment = Record<string, string | undefined>;

const requireValue = (
  environment: AzureAiEnvironment,
  name: string,
  aliases: string[] = [],
): string => {
  for (const key of [name, ...aliases]) {
    const value = environment[key]?.trim();
    if (value) {
      return value;
    }
  }
  throw new Error(`Missing required environment variable: ${name}`);
};

const parsePositiveInteger = (
  raw: string | undefined,
  fallback: number,
  name: string,
): number => {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  return parsed;
};

const normalizeEndpoint = (value: string): string => {
  const endpoint = value.replace(/\/+$/, "");
  const url = new URL(endpoint);
  if (url.protocol !== "https:") {
    throw new Error("AZURE_OPENAI_ENDPOINT must use HTTPS");
  }
  return endpoint.replace(/\/openai\/v1$/, "");
};

export const loadAzureAiConfig = (
  environment: AzureAiEnvironment,
): AzureAiConfig => {
  const webSearchTool = environment.AZURE_WEB_SEARCH_TOOL?.trim() || "web_search";
  if (webSearchTool !== "web_search" && webSearchTool !== "web_search_preview") {
    throw new Error(
      "AZURE_WEB_SEARCH_TOOL must be web_search or web_search_preview",
    );
  }

  const imageDeployment =
    environment.AZURE_OPENAI_IMAGE_DEPLOYMENT?.trim() || undefined;

  return {
    endpoint: normalizeEndpoint(
      requireValue(environment, "AZURE_OPENAI_ENDPOINT"),
    ),
    apiKey: requireValue(environment, "AZURE_OPENAI_API_KEY"),
    textDeployment: requireValue(
      environment,
      "AZURE_OPENAI_TEXT_DEPLOYMENT",
      ["AZURE_OPENAI_DEPLOYMENT"],
    ),
    ...(imageDeployment ? { imageDeployment } : {}),
    imageApiVersion:
      environment.AZURE_OPENAI_IMAGE_API_VERSION?.trim() || "2025-04-01",
    webSearchTool,
    timeoutMs: parsePositiveInteger(
      environment.AZURE_OPENAI_TIMEOUT_MS,
      45_000,
      "AZURE_OPENAI_TIMEOUT_MS",
    ),
    maxRetries: parsePositiveInteger(
      environment.AZURE_OPENAI_MAX_RETRIES,
      1,
      "AZURE_OPENAI_MAX_RETRIES",
    ),
  };
};

