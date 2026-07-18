PRAGMA foreign_keys = ON;

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  coarse_area TEXT,
  daily_text_calls INTEGER NOT NULL DEFAULT 0,
  daily_image_calls INTEGER NOT NULL DEFAULT 0,
  counter_date TEXT NOT NULL
);

CREATE TABLE meals (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  eaten_at TEXT NOT NULL,
  original_image_key TEXT,
  generated_image_key TEXT,
  image_style TEXT CHECK (image_style IN ('natural', 'editorial')),
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  would_eat_again INTEGER NOT NULL DEFAULT 0 CHECK (would_eat_again IN (0, 1)),
  show_in_memories INTEGER NOT NULL DEFAULT 1 CHECK (show_in_memories IN (0, 1)),
  memo TEXT NOT NULL DEFAULT '',
  total_kcal REAL NOT NULL DEFAULT 0,
  protein_g REAL NOT NULL DEFAULT 0,
  fat_g REAL NOT NULL DEFAULT 0,
  carbs_g REAL NOT NULL DEFAULT 0,
  salt_g REAL NOT NULL DEFAULT 0,
  fiber_g REAL NOT NULL DEFAULT 0,
  analysis_confidence REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE meal_items (
  id TEXT PRIMARY KEY,
  meal_id TEXT NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  grams REAL NOT NULL CHECK (grams >= 0),
  ingredients_json TEXT NOT NULL DEFAULT '[]',
  tags_json TEXT NOT NULL DEFAULT '[]',
  nutrition_json TEXT NOT NULL DEFAULT '{}',
  confidence REAL NOT NULL DEFAULT 0,
  user_corrected INTEGER NOT NULL DEFAULT 0 CHECK (user_corrected IN (0, 1))
);

CREATE TABLE nutrition_sources (
  id TEXT PRIMARY KEY,
  meal_item_id TEXT NOT NULL REFERENCES meal_items(id) ON DELETE CASCADE,
  source_url TEXT NOT NULL,
  source_title TEXT NOT NULL,
  source_type TEXT NOT NULL,
  match_type TEXT NOT NULL,
  retrieved_at TEXT NOT NULL
);

CREATE TABLE nutrition_cache (
  cache_key TEXT PRIMARY KEY,
  normalized_name TEXT NOT NULL,
  nutrition_json TEXT NOT NULL,
  sources_json TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE taste_profiles (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  feature TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 0,
  evidence_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (session_id, feature)
);

CREATE TABLE recommendations (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL,
  score REAL NOT NULL,
  score_breakdown_json TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE daily_usage (
  usage_date TEXT NOT NULL,
  metric TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (usage_date, metric)
);

CREATE TABLE uploads (
  image_key TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  kind TEXT NOT NULL CHECK (kind IN ('original', 'generated')),
  created_at TEXT NOT NULL
);

CREATE INDEX idx_meals_session_eaten_at ON meals(session_id, eaten_at DESC);
CREATE INDEX idx_meal_items_meal_id ON meal_items(meal_id);
CREATE INDEX idx_nutrition_cache_expires_at ON nutrition_cache(expires_at);
CREATE INDEX idx_recommendations_session_created_at ON recommendations(session_id, created_at DESC);
CREATE INDEX idx_uploads_session_created_at ON uploads(session_id, created_at DESC);
