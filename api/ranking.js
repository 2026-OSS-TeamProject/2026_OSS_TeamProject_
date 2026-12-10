const { mealRanking } = require("../server/campusDatabase");
const { rankingWindows } = require("../src/data/campusMenus");
const { validDay } = require("../server/schoolMenus");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).setHeader("Allow", "GET").end();
  const { date, meal } = req.query;
  if (!validDay(date) || !Object.hasOwn(rankingWindows, meal)) {
    return res.status(400).json({ error: "집계할 날짜와 끼니(점심·저녁)를 확인해 주세요." });
  }
  try {
    return res.json(await mealRanking(date, meal));
  } catch {
    return res.status(503).json({ error: "랭킹을 불러올 수 없어요." });
  }
};
