const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { Client } = require("pg");
const { weeklyRanking } = require("../server/campusDatabase");

const connectionString = process.env.CAMPUS_TEST_DATABASE_URL;

test("counts reviews once per menu by their creation week in Seoul", { skip: !connectionString }, async () => {
  const db = new Client({ connectionString });
  const single = randomUUID();
  const other = randomUUID();
  const tray = randomUUID();
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query(`INSERT INTO campus.menu VALUES
      ($1,'한스델리','순살찜닭','single'), ($2,'다른 식당','순살찜닭','single'), ($3,'든든한동','점심 식단','tray')`,
      [single, other, tray]);
    for (const [day, key] of [["2026-11-28", other], ["2026-11-29", single], ["2026-12-01", single]]) {
      await db.query("INSERT INTO campus.menu_day VALUES ($1,now(),'test') ON CONFLICT DO NOTHING", [day]);
      await db.query("INSERT INTO campus.offering VALUES ($1,$2,$3,0,'{}')", [day, day + "-" + key, key]);
    }
    for (const [key, time, score] of [
      [single, "2026-11-29T23:59:59+09:00", 1],
      [single, "2026-11-30T00:00:00+09:00", 5],
      [single, "2026-12-06T23:59:59.999+09:00", 3],
      [single, "2026-12-07T00:00:00+09:00", 1],
      [other, "2026-12-01T12:00:00+09:00", 5],
      [tray, "2026-12-02T12:00:00+09:00", 4],
    ]) {
      await db.query("INSERT INTO campus.review VALUES ($1,$2,$3,'리뷰',$4)", [randomUUID(), key, score, time]);
    }
    const ranked = (await weeklyRanking("2026-11-30", db)).filter(row => [single, other, tray].includes(row.menuKey));
    assert.deepEqual(ranked.map(row => [row.menuKey, row.average, row.count]),
      [[other, 5, 1], [single, 4, 2], [tray, 4, 1]]);
    assert.equal(ranked[0].id, "2026-11-28-" + other);
    assert.ok(ranked[1].id.endsWith(single));
    assert.equal(ranked[2].id, null);
  } finally {
    try { await db.query("ROLLBACK"); } finally { await db.end(); }
  }
});
