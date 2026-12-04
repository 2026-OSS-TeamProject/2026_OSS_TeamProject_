const { timingSafeEqual, createHash } = require("node:crypto");
const { saveDay } = require("../server/campusDatabase");
const { schoolMenus, seoulDay } = require("../server/schoolMenus");

module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).setHeader("Allow", "GET").end();
  res.setHeader("Cache-Control", "no-store");
  const secret = process.env.CRON_SECRET;
  const hash = value => createHash("sha256").update(value).digest();
  if (!secret || !timingSafeEqual(hash(req.headers.authorization || ""), hash("Bearer " + secret))) {
    return res.status(401).end();
  }
  const monday = new Date(seoulDay.format(new Date()));
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const dates = Array.from({ length: 7 }, (_, offset) =>
    new Date(monday.getTime() + offset * 86400000).toISOString().slice(0, 10));
  const outcomes = await Promise.allSettled(dates.map(async date => {
    const fetchedAt = new Date();
    await saveDay(date, await schoolMenus(date), fetchedAt);
  }));
  const failed = dates.filter((_, i) => outcomes[i].status === "rejected");
  return res.status(failed.length ? 503 : 200).json({ saved: 7 - failed.length, failed });
};
