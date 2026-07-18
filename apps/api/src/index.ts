import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import {
  AzureAiError,
  AzureAiProvider,
  AzureCloudflareAiProvider,
  loadAzureAiConfig,
} from '@meshinext/ai';
import { ApiException, apiError, booleanToInt, nowIso, parseJson, type ApiContext } from './lib/http';
import { issueSession, requireSession } from './lib/session';
import { validatedImageStream } from './lib/uploads';
import { nutritionForGrams, rescaleNutrition, sumNutrition, type NutritionVector } from './lib/nutrition.ts';
import {
  rankCandidates,
  tasteContribution,
  type RecommendationCandidate,
  type TasteFeature,
} from './lib/scoring.ts';
import { MockAiProvider } from './providers/mock-ai.ts';
import { MOCK_CANDIDATES } from './providers/mock-candidates.ts';
import type { AiProvider, Bindings, MealAnalysis, NutritionFacts, Variables } from './types';

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use('*', async (c, next) => {
  c.set('requestId', crypto.randomUUID());
  await next();
  c.header('x-request-id', c.get('requestId'));
});
app.use('*', logger());
app.use('/api/*', async (c, next) => {
  await next();
  const today = nowIso().slice(0, 10);
  c.executionCtx.waitUntil(
    c.env.DB.prepare(
      `INSERT INTO daily_usage (usage_date, metric, value) VALUES (?, 'api_requests', 1)
       ON CONFLICT(usage_date, metric) DO UPDATE SET value = value + 1`
    ).bind(today).run().catch(() => undefined),
  );
});
app.use('*', async (c, next) => {
  const allowed = (c.env.ALLOWED_ORIGINS ?? 'http://localhost:5173')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  return cors({
    origin: (origin) => allowed.includes(origin) ? origin : allowed[0],
    credentials: true,
    allowHeaders: [
      'Authorization',
      'Content-Type',
      'If-None-Match',
      'X-Image-Style',
    ],
    exposeHeaders: ['Content-Length', 'ETag', 'X-Request-Id'],
    maxAge: 86400,
  })(c, next);
});

app.onError((error, c) => {
  if (error instanceof ApiException) return apiError(c as ApiContext, error);
  if (error instanceof AzureAiError) {
    const status = error.status === 429 ? 429 : 503;
    return apiError(
      c as ApiContext,
      new ApiException(
        status,
        error.code,
        status === 429
          ? 'AIが混雑しています。少し待って再度お試しください'
          : 'AI処理を完了できませんでした',
        error.retryable,
      ),
    );
  }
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
  const configured = Boolean(c.env.SESSION_SIGNING_SECRET || c.env.ADMIN_SECRET);
  return c.json({
    status: d1 && r2 && configured ? 'ok' : 'degraded',
    services: { d1, r2, sessionSigning: configured, aiProvider: c.env.AI_PROVIDER ?? 'mock' },
    requestId: c.get('requestId'),
  }, d1 && r2 && configured ? 200 : 503);
});

app.post('/api/session', async (c) => {
  const session = await issueSession(c as ApiContext);
  return c.json({ ...session, createdAt: nowIso() }, 201);
});

app.use('/api/uploads', requireSession);
app.use('/api/images/*', requireSession);
app.use('/api/meals/*', requireSession);
app.use('/api/meals', requireSession);
app.use('/api/memories', requireSession);
app.use('/api/taste-profile', requireSession);
app.use('/api/recommendations', requireSession);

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
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO uploads (image_key, session_id, content_type, byte_size, kind, created_at)
       VALUES (?, ?, ?, ?, 'original', ?)`
    ).bind(key, sessionId, mime, size, nowIso()),
    usageIncrement(c as ApiContext, 'image_upload_bytes', size),
  ]);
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
  if (!('body' in object)) return new Response(null, { status: 304, headers });
  return new Response(object.body, { headers });
});

app.post('/api/meals/analyze', async (c) => {
  const sessionId = c.get('sessionId')!;
  const input: { imageKey?: string } = await c.req
    .json<{ imageKey?: string }>()
    .catch(() => ({}));
  if (!input.imageKey?.startsWith(`original/${sessionId}/`)) {
    throw new ApiException(400, 'INVALID_IMAGE_KEY', '有効な原本画像を指定してください');
  }
  const imageExists = await c.env.IMAGES.head(input.imageKey);
  if (!imageExists) throw new ApiException(404, 'IMAGE_NOT_FOUND', '解析する画像が見つかりません');
  const provider = aiProvider(c as ApiContext);
  if (isAzure(c as ApiContext)) {
    await consumeTextCalls(c as ApiContext, 2);
  }
  const analysis = await provider.analyzeMeal({ imageKey: input.imageKey });
  const mealId = crypto.randomUUID();
  await saveAnalysis(c as ApiContext, mealId, sessionId, input.imageKey, analysis);
  return c.json({ mealId, analysis }, 201);
});

app.post('/api/meals/:id/recalculate', async (c) => {
  const mealId = c.req.param('id');
  await ownedMeal(c as ApiContext, mealId);
  const body: {
    items?: Array<{ id?: string; name?: string; grams?: number }>;
  } = await c.req.json<{
    items?: Array<{ id?: string; name?: string; grams?: number }>;
  }>().catch(() => ({}));
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 5) {
    throw new ApiException(400, 'INVALID_MEAL_ITEMS', '1〜5品の修正内容を指定してください');
  }
  const stored = await c.env.DB.prepare('SELECT * FROM meal_items WHERE meal_id = ? ORDER BY rowid')
    .bind(mealId).all<Record<string, unknown>>();
  const byId = new Map(stored.results.map((item) => [String(item.id), item]));
  const requestedIds = body.items.map((item) => item.id).filter((id): id is string => typeof id === 'string');
  if (new Set(requestedIds).size !== requestedIds.length) {
    throw new ApiException(400, 'DUPLICATE_MEAL_ITEM', '同じ品目を複数回指定できません');
  }
  const updates: D1PreparedStatement[] = [];
  const nextNutrition: NutritionVector[] = [];
  for (const change of body.items) {
    const current = change.id ? byId.get(change.id) : undefined;
    if (!current) throw new ApiException(400, 'INVALID_MEAL_ITEM', '修正対象の品目が見つかりません');
    const grams = change.grams ?? Number(current.grams);
    if (!Number.isFinite(grams) || grams < 1 || grams > 2000) {
      throw new ApiException(400, 'INVALID_GRAMS', '量は1〜2000gで指定してください');
    }
    const currentNutrition = parseJson<NutritionVector>(String(current.nutrition_json), {
      kcal: 0, proteinG: 0, fatG: 0, carbsG: 0, saltG: 0, fiberG: 0,
    });
    const changedName = typeof change.name === 'string'
      ? change.name.trim().slice(0, 100)
      : '';
    let nutrition = rescaleNutrition(currentNutrition, Number(current.grams), grams);
    if (changedName && changedName !== current.name) {
      if (isAzure(c as ApiContext)) {
        await consumeTextCalls(c as ApiContext, 1);
      }
      const lookup = await aiProvider(c as ApiContext).lookupNutrition({ name: changedName });
      nutrition = nutritionForGrams(lookup.per100g, grams);
      updates.push(
        c.env.DB.prepare('DELETE FROM nutrition_sources WHERE meal_item_id = ?').bind(current.id),
        ...lookup.sources.map((source) => c.env.DB.prepare(
          `INSERT INTO nutrition_sources
           (id, meal_item_id, source_url, source_title, source_type, match_type, retrieved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          crypto.randomUUID(), current.id, source.url, source.title,
          source.sourceType, source.matchType, nowIso(),
        )),
      );
    }
    nextNutrition.push(nutrition);
    updates.push(c.env.DB.prepare(
      `UPDATE meal_items SET name = ?, grams = ?, nutrition_json = ?, user_corrected = 1
       WHERE id = ? AND meal_id = ?`
    ).bind(
      changedName || current.name,
      grams,
      JSON.stringify(nutrition),
      current.id,
      mealId,
    ));
  }
  const changedIds = new Set(requestedIds);
  for (const item of stored.results) {
    if (!changedIds.has(String(item.id))) {
      nextNutrition.push(parseJson<NutritionVector>(String(item.nutrition_json), {
        kcal: 0, proteinG: 0, fatG: 0, carbsG: 0, saltG: 0, fiberG: 0,
      }));
    }
  }
  const total = sumNutrition(nextNutrition);
  updates.push(c.env.DB.prepare(
    `UPDATE meals SET total_kcal = ?, protein_g = ?, fat_g = ?, carbs_g = ?, salt_g = ?, fiber_g = ?
     WHERE id = ?`
  ).bind(total.kcal, total.proteinG, total.fatG, total.carbsG, total.saltG, total.fiberG, mealId));
  await c.env.DB.batch(updates);
  const items = await c.env.DB.prepare('SELECT * FROM meal_items WHERE meal_id = ? ORDER BY rowid')
    .bind(mealId).all<Record<string, unknown>>();
  return c.json({ meal: mapMeal(await ownedMeal(c as ApiContext, mealId)), items: items.results.map(mapItem) });
});

app.post('/api/meals/:id/generate-image', async (c) => {
  const mealId = c.req.param('id');
  const meal = await ownedMeal(c as ApiContext, mealId);
  const input: { style?: 'natural' | 'editorial' } = await c.req
    .json<{ style?: 'natural' | 'editorial' }>()
    .catch(() => ({}));
  const style = input.style ?? 'natural';
  if (!['natural', 'editorial'].includes(style)) {
    throw new ApiException(400, 'INVALID_IMAGE_STYLE', '画像加工はnaturalまたはeditorialを指定してください');
  }
  if (typeof meal.original_image_key !== 'string' || !meal.original_image_key) {
    throw new ApiException(409, 'ORIGINAL_IMAGE_REQUIRED', '加工する原本画像がありません');
  }
  if (isAzure(c as ApiContext)) {
    await consumeImageCall(c as ApiContext);
  }
  const response = await aiProvider(c as ApiContext).proxyImageEdit({
    imageKey: meal.original_image_key,
    style,
  });
  const headers = new Headers(response.headers);
  headers.set('x-request-id', c.get('requestId'));
  headers.set('cache-control', 'no-store');
  return new Response(response.body, { status: response.status, headers });
});

app.post('/api/meals/:id/generated-image', async (c) => {
  const mealId = c.req.param('id');
  const meal = await ownedMeal(c as ApiContext, mealId);
  const sessionId = c.get('sessionId')!;
  const maxImages = Number(c.env.MAX_GENERATED_IMAGES_PER_SESSION ?? 2);
  const today = nowIso().slice(0, 10);
  const usage = await c.env.DB.prepare(
    `SELECT COUNT(*) AS count FROM uploads
     WHERE session_id = ? AND kind = 'generated' AND created_at >= ?`
  ).bind(sessionId, `${today}T00:00:00.000Z`).first<{ count: number }>();
  if ((usage?.count ?? 0) >= maxImages) {
    throw new ApiException(429, 'GENERATED_IMAGE_DAILY_LIMIT', '本日の生成画像保存上限に達しました');
  }
  const maxBytes = Number(c.env.MAX_UPLOAD_BYTES ?? 2 * 1024 * 1024);
  const { body, mime, size } = await validatedImageStream(c.req.raw, maxBytes);
  const imageStyle = c.req.header('x-image-style') ?? 'natural';
  if (!['natural', 'editorial'].includes(imageStyle)) {
    throw new ApiException(400, 'INVALID_IMAGE_STYLE', '画像加工はnaturalまたはeditorialを指定してください');
  }
  const extension = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
  const key = `generated/${sessionId}/${crypto.randomUUID()}.${extension}`;
  await c.env.IMAGES.put(key, body, {
    httpMetadata: { contentType: mime },
    customMetadata: { ownerSessionId: sessionId, mealId, uploadedAt: nowIso() },
  });
  const createdAt = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO uploads (image_key, session_id, content_type, byte_size, kind, created_at)
       VALUES (?, ?, ?, ?, 'generated', ?)`
    ).bind(key, sessionId, mime, size, createdAt),
    c.env.DB.prepare('UPDATE meals SET generated_image_key = ?, image_style = ? WHERE id = ? AND session_id = ?')
      .bind(key, imageStyle, meal.id, sessionId),
    usageIncrement(c as ApiContext, 'image_upload_bytes', size),
  ]);
  return c.json({ imageKey: key, contentType: mime, size }, 201);
});

app.get('/api/meals', async (c) => {
  const sessionId = c.get('sessionId')!;
  const requestedLimit = Number(c.req.query('limit') ?? 20);
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1) {
    throw new ApiException(400, 'INVALID_PAGE_LIMIT', '取得件数は1〜20の整数で指定してください');
  }
  const limit = Math.min(requestedLimit, 20);
  const cursor = c.req.query('cursor') ?? '9999-12-31T23:59:59.999Z';
  if (cursor !== '9999-12-31T23:59:59.999Z' && !Number.isFinite(Date.parse(cursor))) {
    throw new ApiException(400, 'INVALID_CURSOR', 'ページ位置が不正です');
  }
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
  const body: Record<string, unknown> = await c.req
    .json<Record<string, unknown>>()
    .catch(() => ({}));
  if (body.rating !== undefined && (!Number.isInteger(body.rating) || Number(body.rating) < 1 || Number(body.rating) > 5)) {
    throw new ApiException(400, 'INVALID_RATING', '評価は1〜5で指定してください');
  }
  if (body.wouldEatAgain !== undefined && typeof body.wouldEatAgain !== 'boolean') {
    throw new ApiException(400, 'INVALID_WOULD_EAT_AGAIN', 'また食べたい設定は真偽値で指定してください');
  }
  if (body.showInMemories !== undefined && typeof body.showInMemories !== 'boolean') {
    throw new ApiException(400, 'INVALID_MEMORY_SETTING', '思い出表示設定は真偽値で指定してください');
  }
  if (body.memo !== undefined && typeof body.memo !== 'string') {
    throw new ApiException(400, 'INVALID_MEMO', 'メモは文字列で指定してください');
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

app.get('/api/taste-profile', async (c) => {
  const sessionId = c.get('sessionId')!;
  const profile = await rebuildTasteProfile(c as ApiContext, sessionId);
  return c.json({
    features: profile.sort((left, right) => right.weight - left.weight).slice(0, 20),
    summary: profile.length === 0
      ? '評価を保存すると好みが表示されます'
      : `特に「${profile.sort((left, right) => right.weight - left.weight).slice(0, 3).map((item) => item.feature).join('・')}」を好む傾向です`,
  });
});

app.post('/api/recommendations', async (c) => {
  const sessionId = c.get('sessionId')!;
  const input: {
    candidates?: RecommendationCandidate[];
    nutrientTargets?: Partial<NutritionVector>;
    nutrientConsumed?: Partial<NutritionVector>;
    mealPeriod?: 'breakfast' | 'lunch' | 'dinner' | 'late-night';
  } = await c.req.json<{
    candidates?: RecommendationCandidate[];
    nutrientTargets?: Partial<NutritionVector>;
    nutrientConsumed?: Partial<NutritionVector>;
    mealPeriod?: 'breakfast' | 'lunch' | 'dinner' | 'late-night';
  }>().catch(() => ({}));
  const providedCandidates = Array.isArray(input.candidates)
    ? input.candidates.filter(isRecommendationCandidate).slice(0, 50)
    : [];
  const candidates = providedCandidates.length > 0
    ? providedCandidates
    : MOCK_CANDIDATES;
  const profile = await rebuildTasteProfile(c as ApiContext, sessionId);
  const ranked = rankCandidates(candidates, {
    tasteProfile: profile,
    nutrientTargets: sanitizeNutritionInput(input.nutrientTargets, { proteinG: 65, fiberG: 20, carbsG: 250 }),
    nutrientConsumed: sanitizeNutritionInput(
      input.nutrientConsumed,
      await todayNutrition(c as ApiContext, sessionId),
    ),
    mealPeriod: isMealPeriod(input.mealPeriod) ? input.mealPeriod : currentMealPeriod(),
  });
  const createdAt = nowIso();
  if (ranked.length > 0) {
    await c.env.DB.batch(ranked.map((candidate) => {
      const reason = recommendationReason(candidate);
      return c.env.DB.prepare(
        `INSERT INTO recommendations
         (id, session_id, candidate_id, score, score_breakdown_json, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        crypto.randomUUID(), sessionId, candidate.id, candidate.score,
        JSON.stringify(candidate.scoreBreakdown), reason, createdAt,
      );
    }));
  }
  return c.json({
    recommendations: ranked.map((candidate) => ({ ...candidate, reason: recommendationReason(candidate) })),
    generatedAt: createdAt,
    mode: providedCandidates.length ? 'provided-candidates' : 'mock-candidates',
  });
});

app.notFound((c) => apiError(c as ApiContext, new ApiException(404, 'NOT_FOUND', 'APIが見つかりません')));

async function ownedMeal(c: ApiContext, id: string): Promise<Record<string, unknown>> {
  const meal = await c.env.DB.prepare('SELECT * FROM meals WHERE id = ? AND session_id = ?')
    .bind(id, c.get('sessionId')).first<Record<string, unknown>>();
  if (!meal) throw new ApiException(404, 'MEAL_NOT_FOUND', '食事が見つかりません');
  return meal;
}

async function consumeTextCalls(c: ApiContext, amount: number): Promise<void> {
  const sessionId = c.get('sessionId')!;
  const today = nowIso().slice(0, 10);
  const sessionLimit = Number(c.env.MAX_TEXT_CALLS_PER_SESSION ?? 5);
  const globalLimit = Number(c.env.MAX_TEXT_CALLS_GLOBAL ?? 1000);
  await c.env.DB.prepare(
    `UPDATE sessions SET daily_text_calls = 0, daily_image_calls = 0, counter_date = ?
     WHERE id = ? AND counter_date <> ?`
  ).bind(today, sessionId, today).run();
  const session = await c.env.DB.prepare('SELECT daily_text_calls FROM sessions WHERE id = ?')
    .bind(sessionId).first<{ daily_text_calls: number }>();
  if ((session?.daily_text_calls ?? sessionLimit) + amount > sessionLimit) {
    throw new ApiException(429, 'TEXT_DAILY_LIMIT', '本日の解析上限に達しました');
  }
  const global = await c.env.DB.prepare(
    `SELECT value FROM daily_usage WHERE usage_date = ? AND metric = 'azure_text_calls'`
  ).bind(today).first<{ value: number }>();
  if ((global?.value ?? 0) + amount > globalLimit) {
    throw new ApiException(503, 'LIVE_AI_PAUSED', '本日のライブAI上限に達したためデモモードへ切り替えます');
  }
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE sessions SET daily_text_calls = daily_text_calls + ? WHERE id = ?').bind(amount, sessionId),
    c.env.DB.prepare(
      `INSERT INTO daily_usage (usage_date, metric, value) VALUES (?, 'azure_text_calls', ?)
       ON CONFLICT(usage_date, metric) DO UPDATE SET value = value + excluded.value`
    ).bind(today, amount),
  ]);
}

function usageIncrement(c: ApiContext, metric: string, value = 1): D1PreparedStatement {
  return c.env.DB.prepare(
    `INSERT INTO daily_usage (usage_date, metric, value) VALUES (?, ?, ?)
     ON CONFLICT(usage_date, metric) DO UPDATE SET value = value + excluded.value`
  ).bind(nowIso().slice(0, 10), metric, value);
}

async function consumeImageCall(c: ApiContext): Promise<void> {
  const sessionId = c.get('sessionId')!;
  const today = nowIso().slice(0, 10);
  const limit = Number(c.env.MAX_GENERATED_IMAGES_PER_SESSION ?? 2);
  const globalLimit = Number(c.env.MAX_IMAGE_CALLS_GLOBAL ?? 200);
  await c.env.DB.prepare(
    `UPDATE sessions SET daily_text_calls = 0, daily_image_calls = 0, counter_date = ?
     WHERE id = ? AND counter_date <> ?`
  ).bind(today, sessionId, today).run();
  const session = await c.env.DB.prepare('SELECT daily_image_calls FROM sessions WHERE id = ?')
    .bind(sessionId).first<{ daily_image_calls: number }>();
  if ((session?.daily_image_calls ?? limit) >= limit) {
    throw new ApiException(429, 'IMAGE_DAILY_LIMIT', '本日の画像生成上限に達しました');
  }
  const global = await c.env.DB.prepare(
    `SELECT value FROM daily_usage WHERE usage_date = ? AND metric = 'azure_image_calls'`
  ).bind(today).first<{ value: number }>();
  if ((global?.value ?? 0) >= globalLimit) {
    throw new ApiException(503, 'LIVE_IMAGE_PAUSED', '本日のライブ画像生成上限に達しました');
  }
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE sessions SET daily_image_calls = daily_image_calls + 1 WHERE id = ?').bind(sessionId),
    usageIncrement(c, 'azure_image_calls'),
  ]);
}

function aiProvider(c: ApiContext): AiProvider {
  if ((c.env.AI_PROVIDER ?? 'mock') === 'mock') return new MockAiProvider();
  const config = loadAzureAiConfig({
    AZURE_OPENAI_ENDPOINT: c.env.AZURE_OPENAI_ENDPOINT,
    AZURE_OPENAI_API_KEY: c.env.AZURE_OPENAI_API_KEY,
    AZURE_OPENAI_TEXT_DEPLOYMENT: c.env.AZURE_OPENAI_TEXT_DEPLOYMENT,
    AZURE_OPENAI_DEPLOYMENT: c.env.AZURE_OPENAI_DEPLOYMENT,
    AZURE_OPENAI_IMAGE_DEPLOYMENT: c.env.AZURE_OPENAI_IMAGE_DEPLOYMENT,
    AZURE_OPENAI_IMAGE_API_VERSION: c.env.AZURE_OPENAI_IMAGE_API_VERSION,
    AZURE_WEB_SEARCH_TOOL: c.env.AZURE_WEB_SEARCH_TOOL,
    AZURE_OPENAI_TIMEOUT_MS: c.env.AZURE_OPENAI_TIMEOUT_MS,
    AZURE_OPENAI_MAX_RETRIES: c.env.AZURE_OPENAI_MAX_RETRIES,
  });
  return new AzureCloudflareAiProvider(
    new AzureAiProvider(config),
    c.env.IMAGES,
  );
}

function isAzure(c: ApiContext): boolean {
  return c.env.AI_PROVIDER === 'azure';
}

async function rebuildTasteProfile(c: ApiContext, sessionId: string): Promise<TasteFeature[]> {
  const result = await c.env.DB.prepare(
    `SELECT m.rating, m.eaten_at, mi.tags_json
     FROM meals m JOIN meal_items mi ON mi.meal_id = m.id
     WHERE m.session_id = ? AND m.rating IS NOT NULL
     ORDER BY m.eaten_at DESC LIMIT 200`
  ).bind(sessionId).all<{ rating: number; eaten_at: string; tags_json: string }>();
  const aggregate = new Map<string, { weight: number; evidenceCount: number }>();
  for (const row of result.results) {
    const contribution = tasteContribution(row.rating, row.eaten_at);
    for (const feature of parseJson<string[]>(row.tags_json, [])) {
      const current = aggregate.get(feature) ?? { weight: 0, evidenceCount: 0 };
      current.weight += contribution;
      current.evidenceCount += 1;
      aggregate.set(feature, current);
    }
  }
  const profile = Array.from(aggregate, ([feature, value]) => ({
    feature,
    weight: Math.round(Math.max(-2, Math.min(2, value.weight / value.evidenceCount)) * 1000) / 1000,
    evidenceCount: value.evidenceCount,
  }));
  const now = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM taste_profiles WHERE session_id = ?').bind(sessionId),
    ...profile.map((item) => c.env.DB.prepare(
      `INSERT INTO taste_profiles (session_id, feature, weight, evidence_count, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(sessionId, item.feature, item.weight, item.evidenceCount, now)),
  ]);
  return profile;
}

async function todayNutrition(c: ApiContext, sessionId: string): Promise<Partial<NutritionVector>> {
  const start = `${nowIso().slice(0, 10)}T00:00:00.000Z`;
  return await c.env.DB.prepare(
    `SELECT COALESCE(SUM(protein_g), 0) AS proteinG,
            COALESCE(SUM(fiber_g), 0) AS fiberG,
            COALESCE(SUM(carbs_g), 0) AS carbsG
     FROM meals WHERE session_id = ? AND eaten_at >= ?`
  ).bind(sessionId, start).first<Partial<NutritionVector>>() ?? {};
}

function currentMealPeriod(date = new Date()): 'breakfast' | 'lunch' | 'dinner' | 'late-night' {
  const hour = date.getHours();
  if (hour < 10) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 22) return 'dinner';
  return 'late-night';
}

function recommendationReason(candidate: RecommendationCandidate & { scoreBreakdown: { taste: number; nutrition: number; distance: number } }): string {
  const strengths = [
    { label: '好みに合う', value: candidate.scoreBreakdown.taste },
    { label: '不足栄養を補える', value: candidate.scoreBreakdown.nutrition },
    { label: '近くて行きやすい', value: candidate.scoreBreakdown.distance },
  ].sort((left, right) => right.value - left.value).slice(0, 2);
  return `${strengths.map((item) => item.label).join('うえ、')}ためおすすめです。`;
}

function isRecommendationCandidate(value: unknown): value is RecommendationCandidate {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<RecommendationCandidate>;
  const nutrition = candidate.nutrition as Partial<NutritionVector> | undefined;
  return typeof candidate.id === 'string'
    && candidate.id.length > 0
    && typeof candidate.name === 'string'
    && candidate.name.length > 0
    && Array.isArray(candidate.tags)
    && candidate.tags.length <= 20
    && candidate.tags.every((tag) => typeof tag === 'string')
    && typeof candidate.distanceMeters === 'number'
    && Number.isFinite(candidate.distanceMeters)
    && candidate.distanceMeters >= 0
    && Array.isArray(candidate.mealPeriods)
    && candidate.mealPeriods.every((period) => ['breakfast', 'lunch', 'dinner', 'late-night'].includes(period))
    && nutrition !== undefined
    && ['kcal', 'proteinG', 'fatG', 'carbsG', 'saltG', 'fiberG']
      .every((key) => {
        const amount = nutrition[key as keyof NutritionVector];
        return Number.isFinite(amount) && Number(amount) >= 0;
      });
}

function sanitizeNutritionInput(
  value: Partial<NutritionVector> | undefined,
  fallback: Partial<NutritionVector>,
): Partial<NutritionVector> {
  if (!value || typeof value !== 'object') return fallback;
  const result: Partial<NutritionVector> = {};
  for (const key of ['kcal', 'proteinG', 'fatG', 'carbsG', 'saltG', 'fiberG'] as const) {
    const amount = value[key];
    if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 0) result[key] = amount;
  }
  return Object.keys(result).length > 0 ? result : fallback;
}

function isMealPeriod(value: unknown): value is 'breakfast' | 'lunch' | 'dinner' | 'late-night' {
  return typeof value === 'string' && ['breakfast', 'lunch', 'dinner', 'late-night'].includes(value);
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
