import type { Context } from 'hono';
import type { Bindings, Variables } from '../types';

export type ApiContext = Context<{ Bindings: Bindings; Variables: Variables }>;

export class ApiException extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 500 | 503;
  readonly code: string;
  readonly retryable: boolean;

  constructor(
    status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 500 | 503,
    code: string,
    message: string,
    retryable = false,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export function apiError(c: ApiContext, error: ApiException) {
  return c.json(
    {
      error: {
        code: error.code,
        message: error.message,
        retryable: error.retryable,
        requestId: c.get('requestId'),
      },
    },
    error.status,
  );
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function booleanToInt(value: unknown): number {
  return value === true ? 1 : 0;
}

export function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
