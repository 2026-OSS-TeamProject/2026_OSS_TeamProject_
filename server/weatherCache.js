const campusDatabase = require("./campusDatabase");

const minute = 60_000;
const hour = 60 * minute;
const maxAge = 3 * hour;

// KST는 UTC와 분이 같다. 예: 13:44 → 12시 관측, 13:45 → 13시 관측.
function observationSlot(now) {
  return Math.floor((now - 45 * minute) / hour) * hour;
}

function previous(row, now) {
  if (!row?.payload || now - row.observed_at >= maxAge) return null;
  return { ...row.payload, stale: true };
}

async function cachedWeather(nx, ny, now, load) {
  const slot = observationSlot(now);
  const fresh = row => row?.payload && row.observed_at >= slot;
  const coolingDown = row => row?.retry_after > now;
  let client, saved, updated;
  let inTransaction = false;
  try {
    client = await campusDatabase.database().connect();
    const read = async () => (await client.query(
      "SELECT observed_at, payload, retry_after FROM campus.weather_cache WHERE nx=$1 AND ny=$2",
      [nx, ny])).rows[0];
    saved = await read();
    if (fresh(saved)) return saved.payload;
    if (coolingDown(saved)) return previous(saved, now);

    // 같은 격자의 첫 조회와 갱신만 직렬화한다. 대기한 서버는 잠금을 얻은 뒤 다시 읽는다.
    await client.query("BEGIN");
    inTransaction = true;
    await client.query("SELECT pg_advisory_xact_lock($1::int, $2::int)", [nx, ny]);
    saved = await read();
    if (!fresh(saved) && !coolingDown(saved)) {
      updated = await load(slot).catch(() => null);
      if (updated) {
        await client.query(
          `INSERT INTO campus.weather_cache (nx, ny, observed_at, payload) VALUES ($1,$2,$3,$4)
           ON CONFLICT (nx,ny) DO UPDATE SET observed_at=excluded.observed_at,
             payload=excluded.payload, retry_after=NULL`, [nx, ny, new Date(slot), updated]);
      } else {
        // 장애 중에는 5분간 재호출을 막되, 다음 정규 갱신 시각을 넘기지 않는다.
        const retry = Math.min(now + 5 * minute, slot + hour + 45 * minute);
        await client.query(
          `INSERT INTO campus.weather_cache (nx, ny, retry_after) VALUES ($1,$2,$3)
           ON CONFLICT (nx,ny) DO UPDATE SET retry_after=excluded.retry_after`,
          [nx, ny, new Date(retry)]);
      }
    }
    await client.query("COMMIT");
  } catch {
    if (inTransaction) await client.query("ROLLBACK").catch(() => {});
    // DB 미설정·점검 시에는 기존 직접 조회를 유지한다. 쓰기 실패 시 같은 API를 다시 부르지 않는다.
    if (updated === undefined && !fresh(saved) && !coolingDown(saved)) {
      updated = await load(slot).catch(() => null);
    }
  } finally {
    client?.release();
  }
  return updated || (fresh(saved) ? saved.payload : previous(saved, now));
}

module.exports = { cachedWeather, observationSlot };
