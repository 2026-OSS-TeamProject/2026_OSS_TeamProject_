const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const campusDatabase = require("../server/campusDatabase");

test("lounge sets share exact food codes with individual meals and skip large servings", async t => {
  const cache = new Map();
  const previous = process.env.DATA_GO_KR_KEY;
  process.env.DATA_GO_KR_KEY = "fixture";
  t.after(() => {
    if (previous === undefined) delete process.env.DATA_GO_KR_KEY;
    else process.env.DATA_GO_KR_KEY = previous;
  });
  t.mock.method(campusDatabase, "database", () => ({
    async query(sql, [code, nutrients]) {
      if (sql.startsWith("SELECT")) return { rows: cache.has(code) ? [cache.get(code)] : [] };
      cache.set(code, { fresh: true, nutrients });
      return { rows: [] };
    },
  }));
  const get = t.mock.method(axios, "get", async (_, { params }) => {
    assert.equal(params.DB_CLASS_NM, "품목대표");
    const items = [
      { FOOD_NM_KR: "짜장면", FOOD_CD: "other", SERVING_SIZE: "100mL", AMT_NUM1: "98" },
      { FOOD_NM_KR: "짜장면", FOOD_CD: "D403-197000000-0001", SERVING_SIZE: "100mL", AMT_NUM1: "153" },
      { FOOD_NM_KR: "짬뽕밥", FOOD_CD: "other", SERVING_SIZE: "100g" },
      { FOOD_NM_KR: "짬뽕", FOOD_CD: "D403-172000000-0001", SERVING_SIZE: "100mL", AMT_NUM1: "86" },
      { FOOD_NM_KR: "탕수육 소스", FOOD_CD: "other", SERVING_SIZE: "100g" },
    ].filter(row => row.FOOD_NM_KR.includes(params.FOOD_NM_KR));
    return { data: { header: { resultCode: "00" }, body: { items } } };
  });
  const nutrition = require("../api/nutrition");
  async function read(lounge) {
    const response = await nutrition({ query: { lounge } }, {
      status(code) { assert.equal(code, 200); return this; },
      json(body) { return body; },
    });
    return response.items;
  }

  assert.deepEqual(await read("짜장면곱배기"), []);
  assert.equal(get.mock.callCount(), 0);
  const [regular] = await read("짜장면/짜장면곱배기");
  assert.equal(regular.dish, "짜장면 (보통)");
  assert.equal(regular.nutrients.kcal, "153");
  const set = await read("세트A(짜장+홍짬뽕+탕수육)");
  assert.equal(get.mock.callCount(), 3);
  assert.deepEqual(set[0].nutrients, regular.nutrients);
  assert.equal(set[1].nutrients.name, "짬뽕");
  assert.equal(set[2].nutrients, null);
  assert.equal(cache.size, 2);

  cache.get("D403-197000000-0001").fresh = false;
  get.mock.mockImplementation(async () => { throw new Error("offline"); });
  const retry = await read("세트B(짜장+탕수육)");
  assert.equal(retry[0].nutrients.stale, true);
  assert.equal(retry[1].error, true);
});
