import type { NutritionVector } from './nutrition.ts';

export type CachedNutrition = {
  nutrition: NutritionVector;
  sources: Array<{
    url: string;
    title: string;
    sourceType: string;
    matchType: string;
  }>;
  expiresAt: string;
};

export async function readNutritionCache(
  db: D1Database,
  cacheKey: string,
  now = new Date(),
): Promise<CachedNutrition | null> {
  const row = await db.prepare(
    `SELECT nutrition_json, sources_json, expires_at
     FROM nutrition_cache WHERE cache_key = ? AND expires_at > ?`
  ).bind(cacheKey, now.toISOString()).first<{
    nutrition_json: string;
    sources_json: string;
    expires_at: string;
  }>();
  if (!row) return null;
  try {
    return {
      nutrition: JSON.parse(row.nutrition_json) as NutritionVector,
      sources: JSON.parse(row.sources_json) as CachedNutrition['sources'],
      expiresAt: row.expires_at,
    };
  } catch {
    return null;
  }
}

export async function writeNutritionCache(
  db: D1Database,
  input: {
    cacheKey: string;
    normalizedName: string;
    value: CachedNutrition;
  },
): Promise<void> {
  await db.prepare(
    `INSERT INTO nutrition_cache
       (cache_key, normalized_name, nutrition_json, sources_json, expires_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       normalized_name = excluded.normalized_name,
       nutrition_json = excluded.nutrition_json,
       sources_json = excluded.sources_json,
       expires_at = excluded.expires_at`
  ).bind(
    input.cacheKey,
    input.normalizedName,
    JSON.stringify(input.value.nutrition),
    JSON.stringify(input.value.sources),
    input.value.expiresAt,
  ).run();
}
