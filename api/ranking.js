const { weeklyRanking } = require("../server/campusDatabase");
const { validDay } = require("../server/schoolMenus");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).setHeader("Allow", "GET").end();
  const { week } = req.query;
  if (!validDay(week) || new Date(week).getUTCDay() !== 1) {
    return res.status(400).json({ error: "집계할 주의 월요일을 확인해 주세요." });
  }
  try {
    return res.json(await weeklyRanking(week));
  } catch {
    return res.status(503).json({ error: "주간 랭킹을 불러올 수 없어요." });
  }
};
