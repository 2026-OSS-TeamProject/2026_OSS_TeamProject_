const { validDay, seoulDay, schoolMenus } = require("../server/schoolMenus");
const { savedDay, saveDay } = require("../server/campusDatabase");

module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).setHeader("Allow", "GET").end();
  const { date } = req.query;
  if (!validDay(date)) return res.status(400).json({ error: "날짜를 확인해 주세요." });
  res.setHeader("Cache-Control", "no-store");
  const now = new Date();
  const today = seoulDay.format(now);
  const stored = () => savedDay(date).catch(() => undefined);
  if (date < today) {
    const archived = await stored();
    if (archived) return res.json({ items: archived });
  }
  try {
    const items = await schoolMenus(date);
    // 학교가 게시한 식단과 이번 주의 정상 휴무만 보관한다.
    if (items.length || Math.abs(Date.parse(today) - Date.parse(date)) <= 7 * 86400000) {
      try { await saveDay(date, items, now); }
      catch { /* DB 점검 중에도 학교의 식단은 계속 제공한다. */ }
    }
    return res.json({ items });
  } catch {
    const archived = await stored();
    return archived ? res.json({ items: archived }) : res.status(502).json({ error: "식단을 조회할 수 없어요." });
  }
};
