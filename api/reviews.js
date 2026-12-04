const { database } = require("../server/campusDatabase");
const { validDay } = require("../server/schoolMenus");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      if (!validDay(req.query.date)) return res.status(400).end();
      const result = await database().query(
        `SELECT o.display_id AS product_id, r.rating, r.review_text
         FROM campus.offering o JOIN campus.review r USING (menu_key)
         WHERE o.day=$1 ORDER BY r.created_at DESC,r.request_id`, [req.query.date]);
      return res.json(result.rows);
    }
    if (req.method !== "POST") return res.status(405).setHeader("Allow", "GET, POST").end();
    const { date, menuId, menuKey, rating, text, requestId } = req.body || {};
    if (!validDay(date) || typeof menuId !== "string" || typeof menuKey !== "string" ||
        !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        typeof text !== "string" || !text.trim() || text.trim().length > 500 ||
        typeof requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
      return res.status(400).json({ error: "메뉴와 별점, 리뷰 내용을 확인해 주세요." });
    }
    // 표시 순서가 바뀐 이전 탭에서 다른 메뉴에 리뷰를 쓰지 않도록 두 식별자를 함께 확인한다.
    const db = database();
    const written = await db.query(
      `INSERT INTO campus.review (request_id, menu_key, rating, review_text)
       SELECT $1,o.menu_key,$2,$3 FROM campus.offering o
       WHERE o.day=$4 AND o.display_id=$5 AND o.menu_key=$6
       ON CONFLICT (request_id) DO NOTHING RETURNING request_id`,
      [requestId, rating, text.trim(), date, menuId, menuKey]);
    if (written.rowCount) return res.status(201).json({ saved: true });
    const retry = await db.query(
      "SELECT 1 FROM campus.review WHERE request_id=$1 AND menu_key=$2 AND rating=$3 AND review_text=$4",
      [requestId, menuKey, rating, text.trim()]);
    return retry.rowCount ? res.json({ saved: true }) : res.status(409).json({ error: "식단을 다시 확인해 주세요." });
  } catch {
    return res.status(503).json({ error: "현재 리뷰 저장소에 연결할 수 없어요." });
  }
};
