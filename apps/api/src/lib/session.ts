import { getCookie, setCookie } from 'hono/cookie';
import type { MiddlewareHandler } from 'hono';
import { ApiException, nowIso, type ApiContext } from './http';
import type { Bindings, Variables } from '../types';

const COOKIE_NAME = 'meshinext_session';
const encoder = new TextEncoder();

function sessionSecret(c: ApiContext): string {
  return c.env.SESSION_SIGNING_SECRET || c.env.ADMIN_SECRET || '';
}

function base64Url(bytes: ArrayBuffer): string {
  const binary = String.fromCharCode(...new Uint8Array(bytes));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function signature(sessionId: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return base64Url(await crypto.subtle.sign('HMAC', key, encoder.encode(sessionId)));
}

export async function issueSession(
  c: ApiContext,
): Promise<{ sessionId: string; sessionToken: string }> {
  const secret = sessionSecret(c);
  if (secret.length < 32) {
    throw new ApiException(500, 'SERVER_MISCONFIGURED', 'セッション設定が不足しています');
  }
  const id = crypto.randomUUID();
  const value = `${id}.${await signature(id, secret)}`;
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO sessions (id, created_at, last_seen_at, counter_date)
     VALUES (?, ?, ?, ?)`
  ).bind(id, now, now, now.slice(0, 10)).run();
  setCookie(c, COOKIE_NAME, value, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === 'https:',
    sameSite: 'Lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return { sessionId: id, sessionToken: value };
}

async function verifiedSessionId(c: ApiContext): Promise<string | null> {
  const authorization = c.req.header('authorization');
  const bearer = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length).trim()
    : undefined;
  const value = bearer || getCookie(c, COOKIE_NAME);
  if (!value) return null;
  const separator = value.lastIndexOf('.');
  if (separator < 1) return null;
  const id = value.slice(0, separator);
  const supplied = value.slice(separator + 1);
  const expected = await signature(id, sessionSecret(c));
  if (supplied.length !== expected.length) return null;
  const valid = crypto.subtle.timingSafeEqual(
    encoder.encode(supplied),
    encoder.encode(expected),
  );
  return valid ? id : null;
}

export const requireSession: MiddlewareHandler<{
  Bindings: Bindings;
  Variables: Variables;
}> = async (c, next) => {
  const sessionId = await verifiedSessionId(c as ApiContext);
  if (!sessionId) throw new ApiException(401, 'SESSION_REQUIRED', 'セッションを開始してください');
  const exists = await c.env.DB.prepare('SELECT id FROM sessions WHERE id = ?').bind(sessionId).first();
  if (!exists) throw new ApiException(401, 'SESSION_EXPIRED', 'セッションの有効期限が切れています');
  c.set('sessionId', sessionId);
  await c.env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
    .bind(nowIso(), sessionId).run();
  await next();
};
