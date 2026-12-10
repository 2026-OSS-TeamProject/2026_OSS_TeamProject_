const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { Client } = require("pg");
const { mealRanking } = require("../server/campusDatabase");

const connectionString = process.env.CAMPUS_TEST_DATABASE_URL;

test("ranks the day's lunch menus by reviews written during lunch with a smoothed average", { skip: !connectionString }, async () => {
  const db = new Client({ connectionString });
  const day = "2026-11-25";
  const [popular, perfect, dinnerOnly, allDay, quiet] = Array.from({ length: 5 }, () => randomUUID());
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query(`INSERT INTO campus.menu VALUES
      ($1,'한동라운지','홍짬뽕','single'), ($2,'맘스키친','돈까스','single'), ($3,'맘스키친','칼국수','single'),
      ($4,'Han''s Deli','찜닭','single'), ($5,'맘스키친','덮밥','single')`, [popular, perfect, dinnerOnly, allDay, quiet]);
    await db.query("INSERT INTO campus.menu_day VALUES ($1,now(),'test')", [day]);
    for (const [key, meal, position] of [
      [popular, "점심", 0], [popular, "저녁", 1], [perfect, "점심", 2], [dinnerOnly, "저녁", 3], [allDay, null, 4], [quiet, "점심", 5],
    ]) {
      await db.query("INSERT INTO campus.offering VALUES ($1,$2,$3,$4,$5)",
        [day, `${day}-${key}-${position}`, key, position, meal ? { meal } : {}]);
    }
    for (const [key, time, score] of [
      [popular, "11:00", 5], [popular, "12:30", 4], [popular, "14:29", 5], [popular, "19:00", 1],
      [perfect, "12:00", 5], [perfect, "13:00", 5],
      [dinnerOnly, "12:00", 5], // 점심 시간에 썼어도 저녁 메뉴는 점심 순위에 없다
      [allDay, "13:00", 3],
      [quiet, "10:59", 5], [quiet, "14:30", 5], // 창 밖
    ]) {
      await db.query("INSERT INTO campus.review VALUES ($1,$2,$3,'리뷰',$4)", [randomUUID(), key, score, `${day}T${time}:00+09:00`]);
    }
    // 전날 같은 시간의 리뷰는 세지 않는다.
    await db.query("INSERT INTO campus.review VALUES ($1,$2,5,'리뷰','2026-11-24T12:00:00+09:00')", [randomUUID(), popular]);

    const lunch = await mealRanking(day, "점심", db);
    assert.deepEqual(lunch.map(row => [row.menuKey, row.count, Number(row.score.toFixed(2))]),
      [[popular, 3, 4], [perfect, 2, 4], [allDay, 1, 3]]);
    assert.equal(lunch[0].id, `${day}-${popular}-0`);

    const dinner = await mealRanking(day, "저녁", db);
    assert.deepEqual(dinner.map(row => [row.menuKey, row.count]), [[popular, 1]]);
  } finally {
    try { await db.query("ROLLBACK"); } finally { await db.end(); }
  }
});
