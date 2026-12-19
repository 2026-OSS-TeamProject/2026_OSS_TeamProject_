BEGIN;
CREATE SCHEMA IF NOT EXISTS campus;
REVOKE ALL ON SCHEMA campus FROM PUBLIC;

CREATE TABLE IF NOT EXISTS campus.menu (
  menu_key text PRIMARY KEY,
  cafeteria text NOT NULL,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('tray', 'single', 'set'))
);
CREATE TABLE IF NOT EXISTS campus.menu_day (
  day date PRIMARY KEY,
  fetched_at timestamptz NOT NULL,
  fingerprint text NOT NULL
);
CREATE TABLE IF NOT EXISTS campus.offering (
  day date NOT NULL REFERENCES campus.menu_day(day),
  display_id text NOT NULL,
  menu_key text NOT NULL REFERENCES campus.menu(menu_key),
  position integer NOT NULL,
  details jsonb NOT NULL,
  PRIMARY KEY (day, display_id)
);
CREATE INDEX IF NOT EXISTS offering_menu_idx ON campus.offering(menu_key);
CREATE TABLE IF NOT EXISTS campus.review (
  request_id uuid PRIMARY KEY,
  menu_key text NOT NULL REFERENCES campus.menu(menu_key),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text text NOT NULL CHECK (length(btrim(review_text)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE campus.review
  ADD COLUMN IF NOT EXISTS photo_bytes bytea,
  ADD COLUMN IF NOT EXISTS photo_type text,
  ADD COLUMN IF NOT EXISTS author_key text,
  ADD COLUMN IF NOT EXISTS offering_day date,
  ADD COLUMN IF NOT EXISTS offering_id text;
-- 기존 리뷰는 익명으로 유지한다. 식단 재동기화로 원래 항목이 사라져도 리뷰는 남긴다.
CREATE INDEX IF NOT EXISTS review_author_time_idx ON campus.review(author_key, created_at DESC, request_id)
  WHERE author_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS review_menu_time_idx ON campus.review(menu_key, created_at DESC);
CREATE INDEX IF NOT EXISTS review_created_at_idx ON campus.review(created_at);

CREATE TABLE IF NOT EXISTS campus.lounge_nutrition (
  food_code text PRIMARY KEY,
  nutrients jsonb NOT NULL,
  fetched_at timestamptz NOT NULL
);

-- 격자당 최신 관측 한 건을 공유한다. 첫 조회가 실패해도 다음 시도 시각은 남긴다.
CREATE TABLE IF NOT EXISTS campus.weather_cache (
  nx integer NOT NULL,
  ny integer NOT NULL,
  observed_at timestamptz,
  payload jsonb,
  retry_after timestamptz,
  PRIMARY KEY (nx, ny),
  CHECK ((observed_at IS NULL) = (payload IS NULL))
);
COMMIT;
