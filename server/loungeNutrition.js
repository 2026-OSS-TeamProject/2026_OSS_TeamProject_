const { database } = require("./campusDatabase");

// 학교 표기와 식약처 품목대표를 분리한다. 같은 이름이라도 식품 코드별로 기준량과 성분이 다르다.
const jajang = { dish: "짜장면", name: "짜장면", code: "D403-197000000-0001" };
const regularJajang = { ...jajang, dish: "짜장면 (보통)" };
const jjamppong = { dish: "홍짬뽕", name: "짬뽕", code: "D403-172000000-0001" };
const pork = { dish: "탕수육", name: "탕수육", code: "D412-566000000-0001" };
const menus = new Map([
  ["짜장면", [regularJajang]],
  ["짜장면/짜장면곱배기", [regularJajang]],
  ["짜장면/짜장면곱빼기", [regularJajang]],
  ["짜장면/짜장면곱베기", [regularJajang]],
  ["홍짬뽕", [jjamppong]],
  ["찹쌀탕수육(소)", [{ ...pork, dish: "찹쌀탕수육(소)" }]],
  ["세트A(짜장+홍짬뽕+탕수육)", [jajang, jjamppong, pork]],
  ["세트B(짜장+탕수육)", [jajang, pork]],
  ["세트C(홍짬뽕+탕수육)", [jjamppong, pork]],
  ["돼지국밥", [{ dish: "돼지국밥", name: "국밥_돼지고기", code: "D301-004140000-0001" }]],
  ["순두부찌개", [{ dish: "순두부찌개", name: "순두부찌개_모듬", code: "D506-291320000-0001" }]],
  ["부대찌개", [{ dish: "부대찌개", name: "부대찌개", code: "D406-284000000-0001" }]],
  ["닭강정", [{ dish: "닭강정", name: "닭강정", code: "D412-587000000-0001" }]],
]);

async function loadFood(food, lookup) {
  let saved;
  try {
    const result = await database().query(
      `SELECT nutrients, fetched_at > now() - interval '30 days' AS fresh
       FROM campus.lounge_nutrition WHERE food_code=$1`, [food.code]);
    saved = result.rows[0];
    if (saved?.fresh) return saved.nutrients;
  } catch {
    // 로컬 개발이나 DB 점검 중에도 식약처에서 직접 조회할 수 있다.
  }

  const started = new Date();
  let nutrients;
  try {
    nutrients = await lookup(food);
  } catch (error) {
    if (saved) return { ...saved.nutrients, stale: true };
    throw error;
  }
  if (!nutrients) return null;

  try {
    await database().query(
      `INSERT INTO campus.lounge_nutrition (food_code, nutrients, fetched_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (food_code) DO UPDATE
       SET nutrients=excluded.nutrients, fetched_at=excluded.fetched_at
       WHERE campus.lounge_nutrition.fetched_at < excluded.fetched_at`,
      [food.code, nutrients, started]);
  } catch {
    // 캐시 저장 실패는 이미 확인한 영양정보 표시에 영향을 주지 않는다.
  }
  return nutrients;
}

async function loungeNutrition(menu, lookup) {
  const foods = menus.get(menu.normalize("NFC").replace(/\s+/g, "")) || [];
  return Promise.all(foods.map(async food => {
    try {
      const nutrients = await loadFood(food, lookup);
      return { dish: food.dish, nutrients };
    } catch {
      return { dish: food.dish, error: true };
    }
  }));
}

module.exports = { loungeNutrition };
