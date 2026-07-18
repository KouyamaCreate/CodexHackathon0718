import type { Context } from 'hono';
import type { Bindings, Variables } from '../types';

export type ApiContext = Context<{ Bindings: Bindings; Variables: Variables }>;

export class ApiException extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 500 | 503,
    public readonly code: string,
    message: string,
    public readonly retryable = false,
  ) {
    super(message);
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
