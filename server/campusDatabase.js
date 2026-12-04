const { Pool } = require("pg");
const { createHash } = require("node:crypto");

let pool;
function database() {
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) throw new Error("Database is not configured");
  if (!pool) pool = new Pool({ connectionString, max: 2, connectionTimeoutMillis: 4000, idleTimeoutMillis: 10000 });
  return pool;
}

async function saveDay(date, items, fetchedAt) {
  const fingerprint = createHash("sha256").update(JSON.stringify(items)).digest("hex");
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    // 같은 날짜의 자동 동기화와 새로고침이 겹쳐도 늦게 도착한 과거 응답은 쓰지 않는다.
    await client.query("SELECT pg_advisory_xact_lock($1::int)", [Number(date.replaceAll("-", ""))]);
    const previous = (await client.query("SELECT fingerprint, fetched_at FROM campus.menu_day WHERE day=$1", [date])).rows[0];
    if (!previous || previous.fetched_at <= fetchedAt) {
      await client.query(
        `INSERT INTO campus.menu_day VALUES ($1,$2,$3) ON CONFLICT (day) DO UPDATE
         SET fetched_at=excluded.fetched_at, fingerprint=excluded.fingerprint`, [date, fetchedAt, fingerprint]);
      if (previous?.fingerprint !== fingerprint) {
        const entries = items.map(({ menuKey, cafeteria, name, kind, id, ...details }, position) =>
          ({ menu_key: menuKey, cafeteria, name, kind, display_id: id, position, details }));
        const rows = JSON.stringify(entries);
        await client.query(
          `INSERT INTO campus.menu (menu_key,cafeteria,name,kind)
           SELECT DISTINCT ON (menu_key) menu_key,cafeteria,name,kind
           FROM jsonb_to_recordset($1) AS m(menu_key text,cafeteria text,name text,kind text)
           ORDER BY menu_key ON CONFLICT (menu_key) DO NOTHING`, [rows]);
        await client.query("DELETE FROM campus.offering WHERE day=$1", [date]);
        await client.query(
          `INSERT INTO campus.offering (day,display_id,menu_key,position,details)
           SELECT $1,display_id,menu_key,position,details FROM jsonb_to_recordset($2)
           AS o(display_id text,menu_key text,position int,details jsonb)`, [date, rows]);
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function savedDay(date) {
  const result = await database().query(
    `SELECT COALESCE(jsonb_agg(o.details || jsonb_build_object('id',o.display_id,'menuKey',m.menu_key,
      'cafeteria',m.cafeteria,'name',m.name,'kind',m.kind) ORDER BY o.position)
      FILTER (WHERE o.display_id IS NOT NULL), '[]'::jsonb) AS items
     FROM campus.menu_day d LEFT JOIN campus.offering o ON o.day=d.day
     LEFT JOIN campus.menu m ON m.menu_key=o.menu_key WHERE d.day=$1 GROUP BY d.day`, [date]);
  return result.rows[0]?.items;
}

async function weeklyRanking(week, db = database()) {
  // 제공 횟수만큼 리뷰가 늘어나지 않도록 먼저 리뷰만 집계한다.
  const result = await db.query(
    `WITH weekly AS (
       SELECT menu_key, avg(rating)::float8 AS average, count(*)::int AS count
       FROM campus.review
       WHERE created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Seoul')
         AND created_at < (($1::date + 7)::timestamp AT TIME ZONE 'Asia/Seoul')
       GROUP BY menu_key
     )
     SELECT w.menu_key AS "menuKey", m.name, m.cafeteria, w.average, w.count,
            o.display_id AS id, o.details->>'meal' AS meal
     FROM weekly w JOIN campus.menu m USING (menu_key)
     LEFT JOIN LATERAL (
       SELECT display_id, details FROM campus.offering
       WHERE menu_key=w.menu_key
       ORDER BY LEAST(day, $1::date + 6, (now() AT TIME ZONE 'Asia/Seoul')::date) DESC,
                day, position, display_id
       LIMIT 1
     ) o ON true
     ORDER BY w.average DESC, w.count DESC, w.menu_key`, [week]);
  return result.rows;
}

module.exports = { database, saveDay, savedDay, weeklyRanking };
