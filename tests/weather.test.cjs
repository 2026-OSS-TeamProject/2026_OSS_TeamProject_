const assert = require("node:assert/strict");
const test = require("node:test");
const axios = require("axios");
const weather = require("../api/weather");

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
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
  };
  await weather({}, response);
  assert.equal(response.code, 200);
  assert.equal(response.body.temperature, 0);
  assert.equal(response.body.pty, 6);
  assert.equal(response.body.sky, null);

  temperature = "";
  await weather({}, response);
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
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
  };
  await weather({}, response);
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
