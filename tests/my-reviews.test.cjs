const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { Client } = require("pg");
const campusDatabase = require("../server/campusDatabase");
const { sign } = require("../server/schoolSession");

const connectionString = process.env.CAMPUS_TEST_DATABASE_URL;
const origin = "https://campus.example.test";
const secret = "test-session-secret-only-for-campus-reviews";

function session(id, expiresAt = Date.now() + 60000) {
  const value = sign({ user: { id }, schoolDomain: "handong.ac.kr", expiresAt }, secret);
  return `__Host-campus-school-session=${value}`;
}

test("school sessions scope saved reviews, including photos and repeated menus", { skip: !connectionString }, async (t) => {
  const settings = { AUTH_ORIGIN: origin, AUTH_SESSION_SECRET: secret, GOOGLE_CLIENT_ID: "test", GOOGLE_CLIENT_SECRET: "test" };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const db = new Client({ connectionString });
  t.mock.method(campusDatabase, "database", () => db);
  const reviews = require("../api/reviews");
  async function request(cookie, query, body, source = origin, method = body ? "POST" : "GET") {
    const result = { status: 200, headers: {} };
    await reviews({ method, query, body, headers: { cookie, origin: source } }, {
      setHeader(key, value) { result.headers[key] = value; },
      status(code) { result.status = code; return this; },
      json(value) { result.body = value; },
      end(value) { result.body = value; },
    });
    return result;
  }

  const alice = session("student-A");
  const bob = session("student-B");
  const mine = { mine: "1" };
  const date = "2026-12-07";
  const menuKey = randomUUID();
  const menuId = `${date}-${menuKey}`;
  const entry = { date, menuKey, menuId, requestId: randomUUID(), text: "내 점심", rating: 5,
    photoBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+uoAAAAASUVORK5CYII=" };
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query("INSERT INTO campus.menu VALUES ($1,'한동라운지','우동','single')", [menuKey]);
    await db.query("INSERT INTO campus.menu_day VALUES ($1,now(),'test') ON CONFLICT DO NOTHING", [date]);
    await db.query("INSERT INTO campus.offering VALUES ($1,$2,$3,0,'{}'), ($1,$4,$3,1,'{}')",
      [date, menuId, menuKey, menuId + "-dinner"]);
    await db.query("INSERT INTO campus.review (request_id,menu_key,rating,review_text) VALUES ($1,$2,4,'기존 익명')",
      [randomUUID(), menuKey]);
    for (const cookie of [undefined, session("student-A", 1), alice + "x"]) {
      assert.equal((await request(cookie, mine)).status, 401);
      assert.equal((await request(cookie, {}, { ...entry, requireAccount: true })).status, 401);
    }
    assert.equal((await request(alice, {}, entry, "https://other.example.test")).status, 403);
    assert.deepEqual((await request(alice, mine)).body, []);
    assert.equal((await request(alice, {}, { ...entry, authorKey: "student-B" })).status, 201);
    assert.equal((await request(alice, {}, entry)).status, 200);
    assert.equal((await request(bob, {}, entry)).status, 409);
    assert.equal((await request(bob, {}, { ...entry, requestId: randomUUID(), text: "다른 계정" })).status, 201);
    const anonymousId = randomUUID();
    assert.equal((await request(undefined, {}, { ...entry, requestId: anonymousId, text: "새 익명" })).status, 201);

    const list = await request(alice, mine);
    assert.equal(list.headers["Cache-Control"], "no-store");
    assert.equal(list.body.length, 1);
    assert.equal(list.body[0].text, "내 점심");
    assert.equal(list.body[0].photoId, entry.requestId);
    assert.deepEqual(list.body[0].menu, { id: menuId, name: "우동", cafeteria: "한동라운지", date });
    assert.deepEqual((await request(bob, mine)).body.map(row => row.text), ["다른 계정"]);
    const publicRows = (await request(alice, { date })).body.filter(row => row.product_id === menuId);
    assert.equal(publicRows.length, 4);
    assert.deepEqual(publicRows.filter(row => row.mine).map(row => row.review_text), ["내 점심"]);
    assert.ok(publicRows.every(row => !("author_key" in row)));
    assert.ok((await request(undefined, { date })).body.every(row => !row.mine));

    const id = entry.requestId;
    const changes = { rating: 3, text: "  간이 조금 짰어요.  " };
    const photo = async () => (await request(undefined, { photo: id })).body?.toString("base64");
    await t.test("only the author can change a saved review, never an anonymous one", async () => {
      for (const method of ["PATCH", "DELETE"]) {
        const change = (cookie, target = id, source = origin) =>
          request(cookie, { id: target }, method === "PATCH" ? changes : undefined, source, method);
        for (const cookie of [undefined, session("student-A", 1), alice + "x"]) {
          assert.equal((await change(cookie)).status, 401);
        }
        assert.equal((await change(alice, id, "https://other.example.test")).status, 403);
        assert.equal((await change(alice, "invalid")).status, 400);
        assert.equal((await change(bob)).status, 404);
        assert.equal((await change(alice, anonymousId)).status, 404);
        assert.equal((await change(alice, randomUUID())).status, 404);
      }
      assert.deepEqual((await request(alice, mine)).body, list.body);
      assert.equal(await photo(), entry.photoBase64);
    });

    await t.test("edits one review in place and keeps, replaces or removes its photo", async () => {
      const patch = fields => request(alice, { id }, { ...changes, ...fields }, origin, "PATCH");
      for (const invalid of [{ rating: 0 }, { rating: 6 }, { text: "  " }, { text: "a".repeat(501) }, { photoBase64: "bad" }]) {
        assert.equal((await patch(invalid)).status, 400);
      }
      assert.deepEqual((await request(alice, mine)).body, list.body);
      assert.equal((await patch({ menuId: menuId + "-dinner", authorKey: "student-B" })).status, 200);
      assert.deepEqual((await request(alice, mine)).body, [{ ...list.body[0], rating: 3, text: changes.text.trim() }]);
      assert.equal(await photo(), entry.photoBase64);
      const replacement = Buffer.from("ffd8ffe0ffd9", "hex").toString("base64");
      assert.equal((await patch({ photoBase64: replacement })).status, 200);
      assert.equal(await photo(), replacement);
      assert.equal((await patch({ photoBase64: null })).status, 200);
      assert.equal((await request(undefined, { photo: id })).status, 404);
      const updated = (await request(alice, { date })).body.filter(row => row.mine);
      assert.equal(updated.length, 2);
      assert.ok(updated.every(row => row.review_text === changes.text.trim() && row.rating === 3 && !row.photo_id));
      assert.equal((await patch({ photoBase64: entry.photoBase64 })).status, 200);
      assert.equal(await photo(), entry.photoBase64);
    });

    // 동기화로 원래 식단이 없어져도 같은 메뉴의 다른 끼니에 연결하지 않는다.
    await db.query("DELETE FROM campus.offering WHERE day=$1 AND display_id=$2", [date, menuId]);
    assert.equal((await request(alice, mine)).body[0].menu.id, null);
    await t.test("deletes a single review and its photo even after the menu has been resynced", async () => {
      const another = { ...entry, menuId: menuId + "-dinner", requestId: randomUUID(), text: "같은 메뉴의 두 번째 리뷰" };
      assert.equal((await request(alice, {}, another)).status, 201);
      const remove = () => request(alice, { id }, undefined, origin, "DELETE");
      assert.equal((await remove()).status, 204);
      assert.equal((await remove()).status, 404);
      assert.equal((await request(undefined, { photo: id })).status, 404);
      assert.deepEqual((await request(alice, mine)).body.map(row => row.id), [another.requestId]);
      assert.deepEqual((await request(bob, mine)).body.map(row => row.text), ["다른 계정"]);
      const remaining = (await request(undefined, { date })).body.filter(row => row.product_id === another.menuId);
      assert.deepEqual(remaining.map(row => row.review_text).sort(), ["기존 익명", "새 익명", "다른 계정", another.text].sort());
    });
    delete process.env.GOOGLE_CLIENT_SECRET;
    assert.equal((await request(alice, mine)).status, 401);
  } finally {
    try { await db.query("ROLLBACK"); } finally { await db.end(); }
  }
});
