const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { Client } = require("pg");
const campusDatabase = require("../server/campusDatabase");
const { origin, schoolAccount } = require("./helpers/schoolAccount.cjs");

const connectionString = process.env.CAMPUS_TEST_DATABASE_URL;

test("persists a review photo once and serves the original image", { skip: !connectionString }, async (t) => {
  const db = new Client({ connectionString });
  const date = "2026-12-04";
  const menuKey = randomUUID();
  const menuId = `${date}-${menuKey}`;
  const requestId = randomUUID();
  const photoBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+uoAAAAASUVORK5CYII=";
  const body = { date, menuId, menuKey, requestId, rating: 4, text: "사진이 있는 리뷰", photoBase64 };
  t.mock.method(campusDatabase, "database", () => db);
  const reviews = require("../api/reviews");
  const cookie = schoolAccount(t)("student");

  async function request(method, query, body) {
    const result = { status: 200, headers: {} };
    const headers = method === "POST" ? { origin, cookie } : {};
    await reviews({ method, query, body, headers }, {
      setHeader(key, value) { result.headers[key] = value; },
      status(code) { result.status = code; return this; },
      json(value) { result.body = value; },
      end(value) { result.body = value; },
    });
    return result;
  }

  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query("INSERT INTO campus.menu VALUES ($1,'든든한동','점심 식단','tray')", [menuKey]);
    await db.query("INSERT INTO campus.menu_day VALUES ($1,now(),'test') ON CONFLICT DO NOTHING", [date]);
    await db.query("INSERT INTO campus.offering VALUES ($1,$2,$3,0,'{}')", [date, menuId, menuKey]);

    assert.equal((await request("POST", {}, { ...body, photoBase64: "bm90IGFuIGltYWdl" })).status, 400);
    assert.equal((await request("POST", {}, body)).status, 201);
    assert.equal((await request("POST", {}, body)).status, 200);
    assert.equal((await request("POST", {}, { ...body, photoBase64: undefined })).status, 409);
    assert.equal((await request("POST", {}, { ...body, requestId: randomUUID(), photoBase64: undefined })).status, 201);

    const listing = await request("GET", { date });
    const listed = listing.body.filter(({ product_id }) => product_id === menuId);
    assert.equal(listed.length, 2);
    assert.ok(listed.some(({ photo_id }) => photo_id === null));
    assert.ok(listed.some(({ photo_id }) => photo_id === requestId));
    const image = await request("GET", { photo: requestId });
    assert.equal(image.headers["Content-Type"], "image/png");
    assert.equal(image.headers["X-Content-Type-Options"], "nosniff");
    assert.equal(Buffer.from(image.body).toString("base64"), photoBase64);
    assert.equal((await request("GET", { photo: randomUUID() })).status, 404);
  } finally {
    try { await db.query("ROLLBACK"); } finally { await db.end(); }
  }
});
