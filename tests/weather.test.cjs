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
