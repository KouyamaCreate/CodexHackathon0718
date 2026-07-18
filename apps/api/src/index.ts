import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { ApiException, apiError, booleanToInt, nowIso, parseJson, type ApiContext } from './lib/http';
import { issueSession, requireSession } from './lib/session';
import { validatedImageStream } from './lib/uploads';
import { MockAiProvider } from './providers/mock-ai';
import type { Bindings, MealAnalysis, NutritionFacts, Variables } from './types';

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use('*', async (c, next) => {
  c.set('requestId', crypto.randomUUID());
  await next();
  c.header('x-request-id', c.get('requestId'));
});
app.use('*', logger());
app.use('*', async (c, next) => {
  const allowed = (c.env.ALLOWED_ORIGINS ?? 'http://localhost:5173')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  return cors({
    origin: (origin) => allowed.includes(origin) ? origin : allowed[0],
    credentials: true,
    allowHeaders: ['Content-Type', 'If-None-Match'],
    exposeHeaders: ['Content-Length', 'ETag', 'X-Request-Id'],
    maxAge: 86400,
  })(c, next);
});

app.onError((error, c) => {
  if (error instanceof ApiException) return apiError(c as ApiContext, error);
  console.error(JSON.stringify({
    requestId: c.get('requestId'),
    status: 500,
    error: error instanceof Error ? error.name : 'UnknownError',
  }));
  return apiError(c as ApiContext, new ApiException(500, 'INTERNAL_ERROR', '処理に失敗しました', true));
});

app.get('/api/health', async (c) => {
  let d1 = false;
  let r2 = false;
  try {
    await c.env.DB.prepare('SELECT 1 AS ok').first();
    d1 = true;
  } catch {}
  try {
    await c.env.IMAGES.head('__healthcheck__');
    r2 = true;
  } catch {}
  const configured = Boolean(c.env.SESSION_SIGNING_SECRET);
  return c.json({
    status: d1 && r2 && configured ? 'ok' : 'degraded',
    services: { d1, r2, sessionSigning: configured, aiProvider: c.env.AI_PROVIDER ?? 'mock' },
    requestId: c.get('requestId'),
  }, d1 && r2 && configured ? 200 : 503);
});

app.post('/api/session', async (c) => {
  const sessionId = await issueSession(c as ApiContext);
  return c.json({ sessionId, createdAt: nowIso() }, 201);
});

app.use('/api/uploads', requireSession);
app.use('/api/images/*', requireSession);
app.use('/api/meals/*', requireSession);
app.use('/api/meals', requireSession);
app.use('/api/memories', requireSession);

app.post('/api/uploads', async (c) => {
  const sessionId = c.get('sessionId')!;
  const maxBytes = Number(c.env.MAX_UPLOAD_BYTES ?? 2 * 1024 * 1024);
  const maxUploads = Number(c.env.MAX_UPLOADS_PER_SESSION ?? 5);
  const today = nowIso().slice(0, 10);
  const usage = await c.env.DB.prepare(
    `SELECT COUNT(*) AS count FROM uploads
     WHERE session_id = ? AND kind = 'original' AND created_at >= ?`
  ).bind(sessionId, `${today}T00:00:00.000Z`).first<{ count: number }>();
  if ((usage?.count ?? 0) >= maxUploads) {
    throw new ApiException(429, 'UPLOAD_DAILY_LIMIT', '本日の画像アップロード上限に達しました');
  }
  const { body, mime, size } = await validatedImageStream(c.req.raw, maxBytes);
  const extension = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
  const key = `original/${sessionId}/${crypto.randomUUID()}.${extension}`;
  await c.env.IMAGES.put(key, body, {
    httpMetadata: { contentType: mime },
    customMetadata: { ownerSessionId: sessionId, uploadedAt: nowIso() },
  });
  await c.env.DB.prepare(
    `INSERT INTO uploads (image_key, session_id, content_type, byte_size, kind, created_at)
     VALUES (?, ?, ?, ?, 'original', ?)`
  ).bind(key, sessionId, mime, size, nowIso()).run();
  return c.json({ imageKey: key, contentType: mime, size }, 201);
});

app.get('/api/images/:key{.+}', async (c) => {
  const key = c.req.param('key');
  const sessionId = c.get('sessionId')!;
  const authorized = await c.env.DB.prepare(
    'SELECT image_key FROM uploads WHERE image_key = ? AND session_id = ?'
  ).bind(key, sessionId).first();
  if (!authorized) {
    throw new ApiException(403, 'IMAGE_FORBIDDEN', 'この画像を表示する権限がありません');
  }
  const object = await c.env.IMAGES.get(key, { onlyIf: c.req.raw.headers });
  if (!object) throw new ApiException(404, 'IMAGE_NOT_FOUND', '画像が見つかりません');
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'private, max-age=3600');
  return new Response(object.body, { headers });
});

app.post('/api/meals/analyze', async (c) => {
  const sessionId = c.get('sessionId')!;
  const input = await c.req.json<{ imageKey?: string }>().catch(() => ({}));
  if (!input.imageKey?.startsWith(`original/${sessionId}/`)) {
    throw new ApiException(400, 'INVALID_IMAGE_KEY', '有効な原本画像を指定してください');
  }
  const imageExists = await c.env.IMAGES.head(input.imageKey);
  if (!imageExists) throw new ApiException(404, 'IMAGE_NOT_FOUND', '解析する画像が見つかりません');
  if ((c.env.AI_PROVIDER ?? 'mock') !== 'mock') {
    throw new ApiException(503, 'AI_PROVIDER_UNAVAILABLE', 'Azure AI連携は準備中です', true);
  }
  const analysis = await new MockAiProvider().analyzeMeal({ imageKey: input.imageKey });
  const mealId = crypto.randomUUID();
  await saveAnalysis(c as ApiContext, mealId, sessionId, input.imageKey, analysis);
  return c.json({ mealId, analysis }, 201);
});

app.get('/api/meals', async (c) => {
  const sessionId = c.get('sessionId')!;
  const limit = Math.min(Math.max(Number(c.req.query('limit') ?? 20), 1), 20);
  const cursor = c.req.query('cursor') ?? '9999-12-31T23:59:59.999Z';
  const meals = await c.env.DB.prepare(
    `SELECT * FROM meals WHERE session_id = ? AND eaten_at < ?
     ORDER BY eaten_at DESC LIMIT ?`
  ).bind(sessionId, cursor, limit + 1).all<Record<string, unknown>>();
  const hasMore = meals.results.length > limit;
  const rows = meals.results.slice(0, limit);
  return c.json({
    meals: rows.map(mapMeal),
    nextCursor: hasMore ? String(rows.at(-1)?.eaten_at) : null,
  });
});

app.get('/api/meals/:id', async (c) => {
  const meal = await ownedMeal(c as ApiContext, c.req.param('id'));
  const items = await c.env.DB.prepare('SELECT * FROM meal_items WHERE meal_id = ? ORDER BY rowid')
    .bind(c.req.param('id')).all<Record<string, unknown>>();
  return c.json({ meal: mapMeal(meal), items: items.results.map(mapItem) });
});

app.patch('/api/meals/:id', async (c) => {
  const id = c.req.param('id');
  await ownedMeal(c as ApiContext, id);
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  if (body.rating !== undefined && (!Number.isInteger(body.rating) || Number(body.rating) < 1 || Number(body.rating) > 5)) {
    throw new ApiException(400, 'INVALID_RATING', '評価は1〜5で指定してください');
  }
  const memo = typeof body.memo === 'string' ? body.memo.slice(0, 500) : null;
  await c.env.DB.prepare(
    `UPDATE meals SET
       rating = COALESCE(?, rating),
       memo = COALESCE(?, memo),
       would_eat_again = COALESCE(?, would_eat_again),
       show_in_memories = COALESCE(?, show_in_memories)
     WHERE id = ?`
  ).bind(
    body.rating ?? null,
    memo,
    body.wouldEatAgain === undefined ? null : booleanToInt(body.wouldEatAgain),
    body.showInMemories === undefined ? null : booleanToInt(body.showInMemories),
    id,
  ).run();
  return c.json({ meal: mapMeal(await ownedMeal(c as ApiContext, id)) });
});

app.get('/api/memories', async (c) => {
  const sessionId = c.get('sessionId')!;
  const result = await c.env.DB.prepare(
    `SELECT * FROM meals WHERE session_id = ? AND show_in_memories = 1
     ORDER BY eaten_at DESC LIMIT 20`
  ).bind(sessionId).all<Record<string, unknown>>();
  return c.json({ meals: result.results.map(mapMeal) });
});

app.notFound((c) => apiError(c as ApiContext, new ApiException(404, 'NOT_FOUND', 'APIが見つかりません')));

async function ownedMeal(c: ApiContext, id: string): Promise<Record<string, unknown>> {
  const meal = await c.env.DB.prepare('SELECT * FROM meals WHERE id = ? AND session_id = ?')
    .bind(id, c.get('sessionId')).first<Record<string, unknown>>();
  if (!meal) throw new ApiException(404, 'MEAL_NOT_FOUND', '食事が見つかりません');
  return meal;
}

function totals(analysis: MealAnalysis): NutritionFacts {
  return analysis.items.reduce<NutritionFacts>((sum, item) => ({
    kcal: sum.kcal + item.nutrition.kcal,
    proteinG: sum.proteinG + item.nutrition.proteinG,
    fatG: sum.fatG + item.nutrition.fatG,
    carbsG: sum.carbsG + item.nutrition.carbsG,
    saltG: sum.saltG + item.nutrition.saltG,
    fiberG: sum.fiberG + item.nutrition.fiberG,
  }), { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0, saltG: 0, fiberG: 0 });
}

async function saveAnalysis(
  c: ApiContext,
  mealId: string,
  sessionId: string,
  imageKey: string,
  analysis: MealAnalysis,
): Promise<void> {
  const total = totals(analysis);
  const now = nowIso();
  const statements = [
    c.env.DB.prepare(
      `INSERT INTO meals (
        id, session_id, title, eaten_at, original_image_key, total_kcal, protein_g,
        fat_g, carbs_g, salt_g, fiber_g, analysis_confidence, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      mealId, sessionId, analysis.mealTitle, now, imageKey, total.kcal, total.proteinG,
      total.fatG, total.carbsG, total.saltG, total.fiberG, analysis.confidence, now,
    ),
    ...analysis.items.map((item) => c.env.DB.prepare(
      `INSERT INTO meal_items (
        id, meal_id, name, grams, ingredients_json, tags_json, nutrition_json, confidence
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      crypto.randomUUID(), mealId, item.name, item.estimatedGrams,
      JSON.stringify(item.ingredients), JSON.stringify(item.tags ?? []),
      JSON.stringify(item.nutrition), item.confidence,
    )),
  ];
  await c.env.DB.batch(statements);
}

function mapMeal(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    eatenAt: row.eaten_at,
    originalImageKey: row.original_image_key,
    generatedImageKey: row.generated_image_key,
    imageStyle: row.image_style,
    rating: row.rating,
    wouldEatAgain: row.would_eat_again === 1,
    showInMemories: row.show_in_memories === 1,
    memo: row.memo,
    nutrition: {
      kcal: row.total_kcal,
      proteinG: row.protein_g,
      fatG: row.fat_g,
      carbsG: row.carbs_g,
      saltG: row.salt_g,
      fiberG: row.fiber_g,
    },
    analysisConfidence: row.analysis_confidence,
  };
}

function mapItem(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    estimatedGrams: row.grams,
    ingredients: parseJson(String(row.ingredients_json), []),
    tags: parseJson(String(row.tags_json), []),
    nutrition: parseJson(String(row.nutrition_json), {}),
    confidence: row.confidence,
    userCorrected: row.user_corrected === 1,
  };
}

export default app;
