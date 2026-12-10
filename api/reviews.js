const { database } = require("../server/campusDatabase");
const { validDay } = require("../server/schoolMenus");

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxPhotoBytes = 3 * 1024 * 1024;

function readPhoto(base64) {
  if (typeof base64 !== "string" || base64.length > Math.ceil(maxPhotoBytes / 3) * 4) return null;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.toString("base64") !== base64) return null;

  let type;
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") type = "image/jpeg";
  else if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") type = "image/png";
  else if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") type = "image/webp";
  return type ? { bytes, type } : null;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      if (req.query.photo !== undefined) {
        const id = req.query.photo;
        if (typeof id !== "string" || !uuid.test(id)) return res.status(400).end();
        const { rows: [photo] } = await database().query(
          "SELECT photo_bytes, photo_type FROM campus.review WHERE request_id=$1 AND photo_bytes IS NOT NULL", [id]);
        if (!photo) return res.status(404).end();
        res.setHeader("Content-Type", photo.photo_type);
        res.setHeader("X-Content-Type-Options", "nosniff");
        return res.end(photo.photo_bytes);
      }
      if (!validDay(req.query.date)) return res.status(400).end();
      const result = await database().query(
        `SELECT o.display_id AS product_id, r.rating, r.review_text, r.created_at,
           CASE WHEN r.photo_type IS NOT NULL THEN r.request_id END AS photo_id
         FROM campus.offering o JOIN campus.review r USING (menu_key)
         WHERE o.day=$1 ORDER BY r.created_at DESC,r.request_id`, [req.query.date]);
      return res.json(result.rows);
    }
    if (req.method !== "POST") return res.status(405).setHeader("Allow", "GET, POST").end();
    const { date, menuId, menuKey, rating, text, requestId, photoBase64 } = req.body || {};
    if (!validDay(date) || typeof menuId !== "string" || typeof menuKey !== "string" ||
        !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        typeof text !== "string" || !text.trim() || text.trim().length > 500 ||
        typeof requestId !== "string" || !uuid.test(requestId)) {
      return res.status(400).json({ error: "메뉴와 별점, 리뷰 내용을 확인해 주세요." });
    }
    const photo = readPhoto(photoBase64);
    if (photoBase64 !== undefined && !photo) {
      return res.status(400).json({ error: "3MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요." });
    }
    // 표시 순서가 바뀐 이전 탭에서 다른 메뉴에 리뷰를 쓰지 않도록 두 식별자를 함께 확인한다.
    const db = database();
    const written = await db.query(
      `INSERT INTO campus.review (request_id, menu_key, rating, review_text, photo_bytes, photo_type)
       SELECT $1,o.menu_key,$2,$3,$7,$8 FROM campus.offering o
       WHERE o.day=$4 AND o.display_id=$5 AND o.menu_key=$6
       ON CONFLICT (request_id) DO NOTHING RETURNING request_id`,
      [requestId, rating, text.trim(), date, menuId, menuKey, photo?.bytes ?? null, photo?.type ?? null]);
    if (written.rowCount) return res.status(201).json({ saved: true });
    const retry = await db.query(
      `SELECT 1 FROM campus.review WHERE request_id=$1 AND menu_key=$2 AND rating=$3 AND review_text=$4
       AND photo_bytes IS NOT DISTINCT FROM $5`,
      [requestId, menuKey, rating, text.trim(), photo?.bytes ?? null]);
    return retry.rowCount ? res.json({ saved: true }) : res.status(409).json({ error: "식단을 다시 확인해 주세요." });
  } catch {
    return res.status(503).json({ error: "현재 리뷰 저장소에 연결할 수 없어요." });
  }
};
