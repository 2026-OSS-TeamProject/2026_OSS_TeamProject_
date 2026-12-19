const assert = require("node:assert/strict");
const { randomInt } = require("node:crypto");
const test = require("node:test");
const { Pool } = require("pg");
const campusDatabase = require("../server/campusDatabase");
const { cachedWeather } = require("../server/weatherCache");

test("a failed cache write does not discard the observation or call KMA twice", async t => {
  let released = false;
  const client = {
    async query(sql) {
      if (sql.startsWith("INSERT")) throw new Error("read only");
      return { rows: [] };
    },
    release() { released = true; },
  };
  t.mock.method(campusDatabase, "database", () => ({ connect: async () => client }));
  const load = t.mock.fn(async () => ({ temperature: 0 }));
  assert.deepEqual(await cachedWeather(103, 96, Date.now(), load), { temperature: 0 });
  assert.equal(load.mock.callCount(), 1);
  assert.ok(released);
});

const connectionString = process.env.CAMPUS_TEST_DATABASE_URL;
test("PostgreSQL serializes concurrent refreshes and limits old observations to three hours",
  { skip: !connectionString }, async t => {
    const pool = new Pool({ connectionString, max: 5 });
    t.mock.method(campusDatabase, "database", () => pool);
    // 실제 격자와 겹치지 않는 테스트 전용 키만 사용한다.
    const nx = -randomInt(1, 2 ** 30);
    const ny = -randomInt(1, 2 ** 30);
    t.after(async () => {
      try { await pool.query("DELETE FROM campus.weather_cache WHERE nx=$1 AND ny=$2", [nx, ny]); }
      finally { await pool.end(); }
    });
    const load = t.mock.fn(async () => {
      await new Promise(resolve => setTimeout(resolve, 25));
      return { temperature: 8 };
    });
    const read = time => cachedWeather(nx, ny, Date.parse("2026-12-17T" + time + "+09:00"), load);
    const rows = await Promise.all(Array.from({ length: 10 }, () => read("12:45:00")));
    assert.ok(rows.every(row => row.temperature === 8 && !row.stale));
    assert.equal((await read("13:44:59")).temperature, 8);
    assert.equal(load.mock.callCount(), 1);
    load.mock.mockImplementation(async () => { throw new Error("offline"); });
    assert.deepEqual(await read("13:45:00"), { temperature: 8, stale: true });
    assert.ok((await read("13:49:59")).stale);
    assert.equal(load.mock.callCount(), 2);
    assert.ok((await read("14:59:59")).stale);
    assert.equal(await read("15:00:00"), null);
    assert.equal(load.mock.callCount(), 3);
    load.mock.mockImplementation(async () => ({ temperature: 5 }));
    assert.deepEqual(await read("15:05:00"), { temperature: 5 });
    assert.equal(load.mock.callCount(), 4);
  });
