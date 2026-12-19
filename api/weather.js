// Vercel 서버 함수: GET /api/weather
// 기상청 초단기실황(기온·강수)과 초단기예보(하늘 상태), 단기예보(시간대별·최고·최저)를 한동대 격자(nx 103, ny 96)로 조회한다.
const axios = require("axios");
const { cachedWeather, observationSlot } = require("../server/weatherCache");

const BASE = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0";
const NX = 103;
const NY = 96;

// 실황과 초단기예보는 같은 갱신 회차의 정각과 30분 자료를 쓴다.
function kstBase(slot, minuteMark) {
  const t = new Date(slot + 9 * 3600e3);
  return {
    base_date: t.toISOString().slice(0, 10).replace(/-/g, ""),
    base_time: String(t.getUTCHours()).padStart(2, "0") + minuteMark,
  };
}

// 단기예보는 02·05·08·11·14·17·20·23시에 발표되고 10분 뒤부터 받을 수 있다. 가장 최근 발표를 고른다.
function villageBase(now, daily = false) {
  const t = new Date(now + 9 * 3600e3 - 15 * 60e3);
  // 최고·최저는 그날 02시 발표에 06시 최저와 15시 최고가 모두 들어 있다.
  const slot = (daily ? [2] : [23, 20, 17, 14, 11, 8, 5, 2]).find((hour) => hour <= t.getUTCHours());
  if (slot === undefined) t.setUTCDate(t.getUTCDate() - 1);
  return {
    base_date: t.toISOString().slice(0, 10).replace(/-/g, ""),
    base_time: String(slot ?? 23).padStart(2, "0") + "00",
  };
}

// 지금부터 2·4·6·8시간 뒤의 기온·하늘·강수를 고른다.
function hourlyForecast(items, at) {
  const byTime = {};
  for (const { category, fcstDate, fcstTime, fcstValue } of items) {
    if (["TMP", "SKY", "PTY"].includes(category)) (byTime[fcstDate + fcstTime] ??= {})[category] = Number(fcstValue);
  }
  const now = new Date(at + 9 * 3600e3);
  return [2, 4, 6, 8].flatMap((hours) => {
    const t = new Date(now.getTime() + hours * 3600e3);
    const date = t.toISOString().slice(0, 10).replace(/-/g, "");
    const time = String(t.getUTCHours()).padStart(2, "0") + "00";
    const slot = byTime[date + time];
    return slot && Number.isFinite(slot.TMP) ? [{ time, temperature: slot.TMP, sky: slot.SKY ?? null, pty: slot.PTY ?? null }] : [];
  });
}

function dailyRange(items, at) {
  const today = new Date(at + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
  const value = (category) => {
    const item = items.find((i) => i.category === category && i.fcstDate === today);
    return item && String(item.fcstValue).trim() !== "" && Number.isFinite(Number(item.fcstValue)) ? Number(item.fcstValue) : null;
  };
  return { high: value("TMX"), low: value("TMN") };
}

async function callKma(key, operation, base, numOfRows) {
  const { data } = await axios.get(`${BASE}/${operation}`, {
    params: { serviceKey: key, dataType: "JSON", pageNo: 1, numOfRows, ...base, nx: NX, ny: NY },
    timeout: 10000,
  });
  // 기상청은 오류도 HTTP 200으로 보내므로 resultCode를 따로 확인한다.
  const header = data?.response?.header;
  if (header?.resultCode !== "00") throw new Error(header?.resultMsg || "기상청 응답 오류");
  const items = data.response.body?.items?.item;
  if (!Array.isArray(items)) throw new Error("기상청 자료 누락");
  return items;
}

async function loadWeather(key, slot, at) {
  const nowBase = kstBase(slot, "00");
  const [now, forecast, village, daily] = await Promise.all([
    callKma(key, "getUltraSrtNcst", nowBase, 10),
    // 예보가 늦어져도 관측된 기온과 강수 형태는 표시한다.
    callKma(key, "getUltraSrtFcst", kstBase(slot, "30"), 60).catch(() => []),
    callKma(key, "getVilageFcst", villageBase(at), 200).catch(() => []),
    callKma(key, "getVilageFcst", villageBase(at, true), 300).catch(() => []),
  ]);
  const obs = Object.fromEntries(now
    .filter(i => (!i.baseDate || i.baseDate === nowBase.base_date) &&
      (!i.baseTime || i.baseTime === nowBase.base_time))
    .map(i => [i.category, i.obsrValue]));
  const temperature = Number(obs.T1H);
  if (!String(obs.T1H ?? "").trim() || !Number.isFinite(temperature)) {
    throw new Error("기온 관측값 누락");
  }
  const sky = forecast
    .filter(i => i.category === "SKY")
    .sort((a, b) => (a.fcstDate + a.fcstTime).localeCompare(b.fcstDate + b.fcstTime))[0];

  return {
    baseDate: nowBase.base_date,
    baseTime: nowBase.base_time,
    temperature,
    pty: String(obs.PTY ?? "").trim() ? Number(obs.PTY) : null,
    rain1h: obs.RN1,
    humidity: String(obs.REH ?? "").trim() ? Number(obs.REH) : null,
    sky: sky ? Number(sky.fcstValue) : null,
    // 자정을 넘겨 같은 관측을 읽어도 요청 시각에 맞게 예보를 다시 고를 수 있게 한다.
    village: village.filter(i => ["TMP", "SKY", "PTY"].includes(i.category)),
    daily: daily.filter(i => ["TMX", "TMN"].includes(i.category)),
  };
}

// 한 서버에 동시에 들어온 요청은 DB 연결도 한 번만 사용한다.
let pending;
function readWeather(key, at) {
  const slot = observationSlot(at);
  if (pending?.slot === slot) return pending.promise;
  const promise = cachedWeather(NX, NY, at, slotTime => loadWeather(key, slotTime, at))
    .finally(() => { if (pending?.promise === promise) pending = undefined; });
  pending = { slot, promise };
  return promise;
}

module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).setHeader("Allow", "GET").end();
  res.setHeader("Cache-Control", "no-store");
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) return res.status(500).json({ error: "서버에 DATA_GO_KR_KEY가 설정되지 않았습니다." });

  try {
    const at = Date.now();
    const data = await readWeather(key, at);
    if (!data) throw new Error("사용할 수 있는 기상 자료 없음");
    const { village, daily, ...observation } = data;
    return res.status(200).json({
      ...observation,
      ...(data.stale ? { high: null, low: null, hourly: [] } : {
        ...dailyRange(daily, at), hourly: hourlyForecast(village, at),
      }),
    });
  } catch (e) {
    return res.status(502).json({ error: "날씨 정보를 불러오지 못했습니다." });
  }
};
