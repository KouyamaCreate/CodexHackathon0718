export type AzureAiErrorCode =
  | "CONFIGURATION_ERROR"
  | "INVALID_INPUT"
  | "AZURE_TIMEOUT"
  | "AZURE_RATE_LIMIT"
  | "AZURE_AUTH"
  | "AZURE_NOT_FOUND"
  | "AZURE_BAD_RESPONSE"
  | "AZURE_UNAVAILABLE";

export class AzureAiError extends Error {
  readonly code: AzureAiErrorCode;
  readonly status?: number;
  readonly retryable: boolean;
  readonly requestId?: string;

  constructor(options: {
    code: AzureAiErrorCode;
    message: string;
    status?: number;
    retryable?: boolean;
    requestId?: string;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "AzureAiError";
    this.code = options.code;
    if (options.status !== undefined) {
      this.status = options.status;
    }
    this.retryable = options.retryable ?? false;
    if (options.requestId !== undefined) {
      this.requestId = options.requestId;
    }
  }
}

export const errorCodeForStatus = (
  status: number,
): {
  code: AzureAiErrorCode;
  retryable: boolean;
} => {
  if (status === 401 || status === 403) {
    return { code: "AZURE_AUTH", retryable: false };
  }
  if (status === 404) {
    return { code: "AZURE_NOT_FOUND", retryable: false };
  }
  if (status === 429) {
    return { code: "AZURE_RATE_LIMIT", retryable: true };
  }
  if (status >= 500) {
    return { code: "AZURE_UNAVAILABLE", retryable: true };
  }
  return { code: "AZURE_BAD_RESPONSE", retryable: false };
};

