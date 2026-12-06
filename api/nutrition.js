const axios = require("axios");
const { loungeNutrition } = require("../server/loungeNutrition");

const URL = "https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo03/getFoodNtrCpntDbInq03";

async function searchFoods(params) {
  const serviceKey = process.env.DATA_GO_KR_KEY;
  if (!serviceKey) throw new Error("Missing nutrition key");
  const { data } = await axios.get(URL, {
    params: { serviceKey, type: "json", pageNo: 1, ...params },
    timeout: 20000,
  });
  if (data?.header?.resultCode !== "00") throw new Error("Nutrition lookup failed");
  return { items: data.body?.items || [], totalCount: data.body?.totalCount ?? 0 };
}

function nutritionFacts(item) {
  return {
    name: item.FOOD_NM_KR,
    servingSize: item.SERVING_SIZE,
    kcal: item.AMT_NUM1,
    protein: item.AMT_NUM3,
    fat: item.AMT_NUM4,
    carbs: item.AMT_NUM6,
    sodium: item.AMT_NUM13,
  };
}

async function lookupFood({ name, code }) {
  // 이름 검색은 짬뽕밥·소스 등도 반환하므로 선정한 코드와 이름을 모두 확인한다.
  const { items } = await searchFoods({
    FOOD_NM_KR: name.split("_")[0], DB_CLASS_NM: "품목대표", numOfRows: 30,
  });
  const item = items.find(row => row.FOOD_CD === code && row.FOOD_NM_KR === name);
  if (!item || !item.SERVING_SIZE?.trim()) return null;
  return nutritionFacts(item);
}

module.exports = async (req, res) => {
  const { lounge } = req.query;
  if (lounge !== undefined) {
    if (typeof lounge !== "string" || !lounge.trim()) return res.status(400).end();
    const items = await loungeNutrition(lounge, lookupFood);
    return res.status(200).json({ items });
  }

  // 기존 일반 음식명 검색도 같은 식약처 응답 형식을 사용한다.
  if (!process.env.DATA_GO_KR_KEY) return res.status(500).json({ error: "서버에 DATA_GO_KR_KEY가 설정되지 않았습니다." });
  const name = String(req.query.name || "").trim();
  if (!name) return res.status(400).json({ error: "name 파라미터가 필요합니다." });
  try {
    const { items, totalCount } = await searchFoods({ FOOD_NM_KR: name, numOfRows: 5 });
    return res.status(200).json({ query: name, totalCount, items: items.map(nutritionFacts) });
  } catch {
    return res.status(502).json({ error: "영양 정보를 불러오지 못했습니다." });
  }
};
