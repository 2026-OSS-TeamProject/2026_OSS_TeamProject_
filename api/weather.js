// Vercel 서버 함수: GET /api/weather
// 기상청 초단기실황(기온·강수)과 초단기예보(하늘 상태)를 한동대 격자(nx 103, ny 96)로 조회한다.
const axios = require("axios");

const BASE = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0";
const NX = 103;
const NY = 96;

// Vercel 서버는 UTC이므로 KST(+9시간)로 바꾼 뒤, 발표 직후 자료가 없을 때를 피해 몇십 분 앞 시각을 쓴다.
function kstBase(minutesBack, minuteMark) {
  const t = new Date(Date.now() + 9 * 3600e3 - minutesBack * 60e3);
  return {
    base_date: t.toISOString().slice(0, 10).replace(/-/g, ""),
    base_time: String(t.getUTCHours()).padStart(2, "0") + minuteMark,
  };
}

async function callKma(key, operation, base, numOfRows) {
  const { data } = await axios.get(`${BASE}/${operation}`, {
    params: { serviceKey: key, dataType: "JSON", pageNo: 1, numOfRows, ...base, nx: NX, ny: NY },
    timeout: 10000,
  });
  // 기상청은 오류도 HTTP 200으로 보내므로 resultCode를 따로 확인한다.
  const header = data?.response?.header;
  if (header?.resultCode !== "00") throw new Error(header?.resultMsg || "기상청 응답 오류");
  return data.response.body.items.item;
}

module.exports = async (req, res) => {
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) return res.status(500).json({ error: "서버에 DATA_GO_KR_KEY가 설정되지 않았습니다." });

  try {
    const nowBase = kstBase(40, "00");
    const [now, forecast] = await Promise.all([
      callKma(key, "getUltraSrtNcst", nowBase, 10),
      // 하늘 예보가 늦어져도 관측된 기온과 강수 형태는 표시한다.
      callKma(key, "getUltraSrtFcst", kstBase(45, "30"), 60).catch(() => []),
    ]);
    const obs = Object.fromEntries(now.map((i) => [i.category, i.obsrValue]));
    const temperature = Number(obs.T1H);
    if (!String(obs.T1H ?? "").trim() || !Number.isFinite(temperature)) {
      throw new Error("기온 관측값 누락");
    }
    const sky = forecast
      .filter((i) => i.category === "SKY")
      .sort((a, b) => (a.fcstDate + a.fcstTime).localeCompare(b.fcstDate + b.fcstTime))[0];

    return res.status(200).json({
      baseDate: nowBase.base_date,
      baseTime: nowBase.base_time,
      temperature,
      pty: String(obs.PTY ?? "").trim() ? Number(obs.PTY) : null, // 0 없음, 1·5 비, 2·6 비/눈, 3·7 눈
      rain1h: obs.RN1, // 1시간 강수량(mm)
      humidity: Number(obs.REH), // 습도(%)
      sky: sky ? Number(sky.fcstValue) : null, // 하늘 상태: 1 맑음, 3 구름많음, 4 흐림
    });
  } catch (e) {
    return res.status(502).json({ error: "날씨 정보를 불러오지 못했습니다." });
  }
};
