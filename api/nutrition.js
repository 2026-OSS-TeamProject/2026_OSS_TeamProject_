// Vercel 서버 함수: GET /api/nutrition?name=메뉴이름
// 식약처 식품영양성분DB를 서버에서 호출해 인증키를 브라우저에 노출하지 않는다.
const axios = require("axios");

const URL = "https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo03/getFoodNtrCpntDbInq03";

module.exports = async (req, res) => {
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) return res.status(500).json({ error: "서버에 DATA_GO_KR_KEY가 설정되지 않았습니다." });

  const name = String(req.query.name || "").trim();
  if (!name) return res.status(400).json({ error: "name 파라미터가 필요합니다." });

  try {
    const { data } = await axios.get(URL, {
      params: { serviceKey: key, type: "json", pageNo: 1, numOfRows: 5, FOOD_NM_KR: name },
      timeout: 20000,
    });
    if (data?.header?.resultCode !== "00") {
      return res.status(502).json({ error: data?.header?.resultMsg || "식약처 응답 오류" });
    }
    // 결과가 없으면 items가 오지 않으므로 빈 배열로 바꾼다. 값은 100g(또는 100mL) 기준이다.
    const items = (data.body?.items || []).map((i) => ({
      name: i.FOOD_NM_KR,
      servingSize: i.SERVING_SIZE,
      kcal: i.AMT_NUM1,
      protein: i.AMT_NUM3,
      fat: i.AMT_NUM4,
      carbs: i.AMT_NUM6,
      sodium: i.AMT_NUM13,
    }));
    return res.status(200).json({ query: name, totalCount: data.body?.totalCount ?? 0, items });
  } catch (e) {
    return res.status(502).json({ error: "영양 정보를 불러오지 못했습니다." });
  }
};
