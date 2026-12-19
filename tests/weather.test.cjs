const assert = require("node:assert/strict");
const test = require("node:test");
const axios = require("axios");
const weather = require("../api/weather");
const campusDatabase = require("../server/campusDatabase");

// 로컬에 운영 연결 설정이 있더라도 모의 기상 자료를 저장하지 않는다.
test.beforeEach(t => {
  t.mock.method(campusDatabase, "database", () => { throw new Error("offline"); });
});

test("a missing forecast preserves KMA observations but missing temperature never becomes zero", async t => {
  const previousKey = process.env.DATA_GO_KR_KEY;
  process.env.DATA_GO_KR_KEY = "fixture";
  t.after(() => {
    if (previousKey === undefined) delete process.env.DATA_GO_KR_KEY;
    else process.env.DATA_GO_KR_KEY = previousKey;
  });

  let temperature = "0";
  t.mock.method(axios, "get", async url => {
    if (url.endsWith("getUltraSrtFcst")) {
      return { data: { response: { header: { resultCode: "03" } } } };
    }
    const item = [
      { category: "T1H", obsrValue: temperature },
      { category: "PTY", obsrValue: "6" },
      { category: "REH", obsrValue: "84" },
    ];
    return { data: { response: { header: { resultCode: "00" }, body: { items: { item } } } } };
  });
  const response = {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
  };
  await weather({ method: "GET" }, response);
  assert.equal(response.code, 200);
  assert.equal(response.body.temperature, 0);
  assert.equal(response.body.pty, 6);
  assert.equal(response.body.sky, null);

  temperature = "";
  await weather({ method: "GET" }, response);
  assert.equal(response.code, 502);
  assert.equal(response.body.temperature, undefined);
});

test("returns today's high and low and a forecast every 2 hours from the short-range forecast", async t => {
  const previousKey = process.env.DATA_GO_KR_KEY;
  process.env.DATA_GO_KR_KEY = "fixture";
  t.after(() => {
    if (previousKey === undefined) delete process.env.DATA_GO_KR_KEY;
    else process.env.DATA_GO_KR_KEY = previousKey;
  });
  // 2026-12-12 13:20 KST
  t.mock.method(Date, "now", () => Date.parse("2026-12-12T13:20:00+09:00"));
  const bases = [];
  const forecast = (date, time, values) => Object.entries(values).map(([category, fcstValue]) => ({ category, fcstDate: date, fcstTime: time, fcstValue }));
  t.mock.method(axios, "get", async (url, { params }) => {
    let item = [{ category: "T1H", obsrValue: "9" }, { category: "PTY", obsrValue: "0" }];
    if (url.endsWith("getUltraSrtFcst")) item = [];
    if (url.endsWith("getVilageFcst")) {
      bases.push(`${params.base_date} ${params.base_time}`);
      item = params.base_time === "0200"
        ? [...forecast("20261212", "0600", { TMN: "1.0" }), ...forecast("20261212", "1500", { TMX: "12.0" }), ...forecast("20261213", "0600", { TMN: "-3.0" })]
        : [
          ...forecast("20261212", "1500", { TMP: "11", SKY: "1", PTY: "0" }),
          ...forecast("20261212", "1600", { TMP: "10", SKY: "3", PTY: "0" }),
          ...forecast("20261212", "1700", { TMP: "8", SKY: "4", PTY: "4" }),
          ...forecast("20261212", "1900", { TMP: "6", SKY: "4", PTY: "1" }),
          ...forecast("20261212", "2100", { TMP: "4", SKY: "4", PTY: "3" }),
        ];
    }
    return { data: { response: { header: { resultCode: "00" }, body: { items: { item } } } } };
  });
  const response = {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
  };
  await weather({ method: "GET" }, response);
  assert.equal(response.code, 200);
  assert.deepEqual(bases.sort(), ["20261212 0200", "20261212 1100"]);
  assert.equal(response.body.high, 12);
  assert.equal(response.body.low, 1);
  assert.deepEqual(response.body.hourly, [
    { time: "1500", temperature: 11, sky: 1, pty: 0 },
    { time: "1700", temperature: 8, sky: 4, pty: 4 },
    { time: "1900", temperature: 6, sky: 4, pty: 1 },
    { time: "2100", temperature: 4, sky: 4, pty: 3 },
  ]);
});

test("identical requests share one refresh, and cached forecasts follow the Korean calendar", async t => {
  const old = process.env.DATA_GO_KR_KEY;
  process.env.DATA_GO_KR_KEY = "fixture";
  t.after(() => {
    if (old === undefined) delete process.env.DATA_GO_KR_KEY;
    else process.env.DATA_GO_KR_KEY = old;
  });
  let at = Date.parse("2026-12-31T23:45:00+09:00");
  t.mock.method(Date, "now", () => at);
  let row;
  const client = {
    release() {},
    async query(sql, values) {
      if (sql.startsWith("SELECT observed_at")) return { rows: row ? [row] : [] };
      if (sql.startsWith("INSERT") && values.length === 4) {
        row = { observed_at: values[2], payload: values[3] };
      } else if (sql.startsWith("INSERT")) {
        row = { ...row, retry_after: values[2] };
      }
    },
  };
  campusDatabase.database.mock.mockImplementation(() => ({ connect: async () => client }));
  let delayed = false;
  const get = t.mock.method(axios, "get", async (url, { params }) => {
    let item = [];
    if (url.endsWith("getUltraSrtNcst")) {
      item = [{ category: "T1H", obsrValue: "0", baseDate: params.base_date,
        baseTime: delayed ? "1900" : params.base_time }];
    } else if (url.endsWith("getVilageFcst")) {
      item = [
        { category: "TMX", fcstDate: "20261231", fcstValue: "7" },
        { category: "TMX", fcstDate: "20270101", fcstValue: "4" },
        { category: "TMP", fcstDate: "20270101", fcstTime: "0200", fcstValue: "-2" },
      ];
    }
    return { data: { response: { header: { resultCode: "00" }, body: { items: { item } } } } };
  });
  const read = () => weather({ method: "GET" }, {
    setHeader() {}, status(code) { this.code = code; return this; },
    json(body) { return { code: this.code, ...body }; },
  });
  const results = await Promise.all(Array.from({ length: 10 }, read));
  assert.ok(results.every(r => r.code === 200 && r.high === 7 && r.baseTime === "2300"));
  assert.equal(get.mock.callCount(), 4);
  at = Date.parse("2027-01-01T00:44:59+09:00");
  const midnight = await read();
  assert.equal(midnight.high, 4);
  assert.equal(midnight.hourly[0].temperature, -2);
  assert.equal(midnight.village, undefined);
  assert.equal(get.mock.callCount(), 4);
  at += 1000;
  delayed = true;
  const saved = await read();
  assert.equal(saved.stale, true);
  assert.equal(saved.temperature, 0);
  assert.equal(saved.baseDate, "20261231");
  assert.deepEqual(saved.hourly, []);
  assert.equal(saved.high, null);
  assert.equal((await read()).stale, true);
  assert.equal(get.mock.callCount(), 8);
  delayed = false;
  at += 5 * 60_000;
  const current = await read();
  assert.equal(current.baseTime, "0000");
  assert.equal(current.baseDate, "20270101");
  assert.ok(!current.stale);
  assert.equal(get.mock.callCount(), 12);
});
