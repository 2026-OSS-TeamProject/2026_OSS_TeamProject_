const assert = require("node:assert/strict");
const { createHash, randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { Client } = require("pg");
const campusDatabase = require("../server/campusDatabase");
const { origin, schoolAccount } = require("./helpers/schoolAccount.cjs");

const connectionString = process.env.CAMPUS_TEST_DATABASE_URL;

const oldToken = "1".repeat(64);
const oldCookie = `campus-review-owner=${oldToken}`;

async function request(method, query, cookie, body, requestOrigin = origin) {
  const reviews = require("../api/reviews");
  const result = { status: 200, headers: {} };
  await reviews({ method, query, body, headers: { origin: requestOrigin, cookie } }, {
    setHeader(key, value) { result.headers[key] = value; },
    status(code) { result.status = code; return this; },
    json(value) { result.body = value; },
    end(value) { result.body = value; },
  });
  return result;
}

test("private review operations require a valid school session", async t => {
  const session = schoolAccount(t);
  const id = randomUUID();
  const valid = session("student");
  const body = { rating: 4, text: "리뷰", user: { id: "student" }, requestId: id };
  for (const cookie of [undefined, oldCookie, valid + "x", session("student", "handong.edu.example"),
    session("student", "handong.edu", Date.now() - 1000), session("")]) {
    assert.equal((await request("GET", { mine: "1" }, cookie)).status, 401);
    for (const method of ["POST", "PATCH", "DELETE"]) {
      assert.equal((await request(method, { id }, cookie, body)).status, 401);
    }
  }
  for (const method of ["POST", "PATCH", "DELETE"]) {
    for (const site of [null, "https://other.example.test"]) {
      assert.equal((await request(method, { id }, valid, body, site)).status, 403);
    }
  }
  delete process.env.GOOGLE_CLIENT_SECRET;
  assert.equal((await request("POST", {}, valid, body)).status, 401);
});

test("the same school account can manage its reviews across devices, but cannot claim guest reviews", { skip: !connectionString }, async t => {
  const db = new Client({ connectionString });
  t.mock.method(campusDatabase, "database", () => db);
  delete require.cache[require.resolve("../api/reviews")];
  const session = schoolAccount(t);
  const firstSession = session("student-a");
  const browser = session("student-a", "handong.edu", Date.now() + 120000);
  const other = session("student-b", "handong.edu");
  const mine = async cookie => (await request("GET", { mine: "1" }, cookie)).body;
  const date = "2026-12-07";
  const menuKey = randomUUID();
  const menuId = date + "-" + menuKey;
  const oldId = randomUUID();
  const id = randomUUID();
  const entry = { date, menuId, menuKey, requestId: id, text: "우동", rating: 3,
    photoBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+uoAAAAASUVORK5CYII=" };
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query("INSERT INTO campus.menu VALUES ($1,'한동라운지','우동','single')", [menuKey]);
    await db.query("INSERT INTO campus.menu_day VALUES ($1,now(),'test') ON CONFLICT DO NOTHING", [date]);
    await db.query("INSERT INTO campus.offering VALUES ($1,$2,$3,0,'{}'),($1,$4,$3,1,'{}')",
      [date, menuId, menuKey, menuId + "-dinner"]);
    await db.query("INSERT INTO campus.review (request_id,menu_key,rating,review_text) VALUES ($1,$2,4,'기존 리뷰')",
      [oldId, menuKey]);
    const oldKey = createHash("sha256").update(`campus:guest:${oldToken}`).digest("hex");
    const guestId = randomUUID();
    await db.query("INSERT INTO campus.review (request_id,menu_key,rating,review_text,author_key) VALUES ($1,$2,4,'비로그인 리뷰',$3)",
      [guestId, menuKey, oldKey]);
    const first = await request("POST", {}, firstSession + "; " + oldCookie, entry);
    assert.equal(first.status, 201);
    assert.equal(first.headers["Set-Cookie"], undefined);
    const retry = await request("POST", {}, browser, entry);
    assert.equal(retry.status, 200);
    assert.equal(retry.headers["Set-Cookie"], undefined);
    assert.equal((await request("POST", {}, other, entry)).status, 409);
    const second = await request("POST", {}, other, { ...entry, requestId: randomUUID(), text: "다른 계정" });
    assert.equal(second.status, 201);
    assert.deepEqual(await mine(firstSession + "; " + oldCookie), await mine(browser));
    const [original] = await mine(browser);
    assert.equal(original.id, id);
    assert.equal(original.menu.id, menuId);
    const list = async cookie => (await request("GET", { date }, cookie)).body.filter(row => row.product_id === menuId);
    const publicRows = await list(undefined);
    assert.equal(publicRows.length, 4);
    assert.ok(publicRows.some(row => row.photo_id === id));
    assert.ok(publicRows.every(row => !row.editable_id && !("author_key" in row)));
    assert.deepEqual((await list(browser)).filter(row => row.editable_id).map(row => row.editable_id), [id]);

    const changes = { text: "수정한 리뷰", rating: 5 };
    for (const method of ["PATCH", "DELETE"]) {
      assert.equal((await request(method, { id }, other, changes)).status, 404);
      assert.equal((await request(method, { id: guestId }, browser + "; " + oldCookie, changes)).status, 404);
      assert.equal((await request(method, { id: oldId }, browser, changes)).status, 404);
      assert.equal((await request(method, { id }, browser, changes, "https://other.example.test")).status, 403);
    }
    const edit = fields => request("PATCH", { id }, browser, { ...changes, ...fields });
    for (const invalid of [{ text: " " }, { text: "가".repeat(501) }, { rating: 6 }, { photoBase64: "bad" }]) {
      assert.equal((await edit(invalid)).status, 400);
    }
    assert.deepEqual(await mine(browser), [original]);
    assert.equal((await edit({ menuId: menuId + "-dinner" })).status, 200);
    assert.deepEqual(await mine(browser), [{ ...original, ...changes }]);
    const photo = () => request("GET", { photo: id });
    assert.equal((await photo()).body.toString("base64"), entry.photoBase64);
    const replacement = Buffer.from("ffd8ffe0ffd9", "hex").toString("base64");
    assert.equal((await edit({ photoBase64: replacement })).status, 200);
    assert.equal((await photo()).body.toString("base64"), replacement);
    assert.equal((await edit({ photoBase64: null })).status, 200);
    assert.equal((await photo()).status, 404);
    assert.equal((await edit({ photoBase64: entry.photoBase64 })).status, 200);
    const next = { ...entry, requestId: randomUUID(), text: "두 번째 글" };
    assert.equal((await request("POST", {}, browser, next)).status, 201);
    assert.equal((await mine(browser)).length, 2);
    assert.equal((await request("DELETE", { id }, browser)).status, 204);
    assert.equal((await photo()).status, 404);
    assert.deepEqual((await mine(browser)).map(row => row.id), [next.requestId]);
    assert.deepEqual((await mine(other)).map(row => row.text), ["다른 계정"]);
    assert.equal((await list()).length, 4);
  } finally {
    try { await db.query("ROLLBACK"); } finally { await db.end(); }
  }
});
