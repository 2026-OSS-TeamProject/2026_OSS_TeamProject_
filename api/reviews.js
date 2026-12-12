const { createHash, randomBytes } = require("node:crypto");
const { database } = require("../server/campusDatabase");
const { validDay } = require("../server/schoolMenus");

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxPhotoBytes = 3 * 1024 * 1024;

// 사진 주소에도 노출되는 리뷰 ID와 별개로, 브라우저가 가진 난수의 해시만 저장한다.
function ownerKey(token) {
  return createHash("sha256").update(`campus:guest:${token}`).digest("hex");
}

function ownerCookie(token, host) {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  return `campus-review-owner=${token}; Path=/api/reviews; HttpOnly; SameSite=Strict; Max-Age=31536000${local ? "" : "; Secure"}`;
}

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
    const { cookie, host, origin } = req.headers || {};
    const token = cookie?.match(/(?:^|;\s*)campus-review-owner=([a-f0-9]{64})(?:;|$)/)?.[1];
    const authorKey = token ? ownerKey(token) : null;
    if (req.method === "GET") {
      if (req.query.mine !== undefined) {
        if (req.query.mine !== "1" || req.query.date !== undefined || req.query.photo !== undefined) return res.status(400).end();
        if (!authorKey) return res.json([]);
        // 같은 단품이 여러 날 제공돼도 작성 당시의 식단에만 연결한다.
        const result = await database().query(
          `SELECT r.request_id AS id, r.rating, r.review_text AS text, r.created_at AS "createdAt",
             CASE WHEN r.photo_type IS NOT NULL THEN r.request_id END AS "photoId",
             json_build_object('id', o.display_id, 'name', m.name, 'cafeteria', m.cafeteria,
                               'date', r.offering_day) AS menu
           FROM campus.review r JOIN campus.menu m ON m.menu_key = r.menu_key
           LEFT JOIN campus.offering o ON o.day = r.offering_day AND o.display_id = r.offering_id AND o.menu_key = r.menu_key
           WHERE r.author_key = $1 ORDER BY r.created_at DESC, r.request_id`, [authorKey]);
        return res.json(result.rows);
      }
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
           CASE WHEN r.author_key = $2 THEN r.request_id END AS editable_id,
           CASE WHEN r.photo_type IS NOT NULL THEN r.request_id END AS photo_id
         FROM campus.offering o JOIN campus.review r USING (menu_key)
         WHERE o.day=$1 ORDER BY r.created_at DESC,r.request_id`, [req.query.date, authorKey]);
      return res.json(result.rows);
    }
    if (!["POST", "PATCH", "DELETE"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST, PATCH, DELETE");
      return res.status(405).end();
    }
    const creating = req.method === "POST";
    if ((origin && (!URL.canParse(origin) || new URL(origin).host !== host)) ||
        req.headers?.["sec-fetch-site"] === "cross-site") {
      return res.status(403).end();
    }
    const { date, menuId, menuKey, rating, text, photoBase64 } = req.body || {};
    const requestId = creating ? req.body?.requestId : req.query.id;
    if (typeof requestId !== "string" || !uuid.test(requestId)) {
      return res.status(400).json({ error: "리뷰를 확인해 주세요." });
    }
    const missing = () => res.status(404).json({ error: "이 브라우저에서 관리할 수 있는 리뷰가 아니에요. 목록을 새로고침해 주세요." });
    if (!creating && !authorKey) return missing();
    if (req.method === "DELETE") {
      const removed = await database().query(
        "DELETE FROM campus.review WHERE request_id=$1 AND author_key=$2", [requestId, authorKey]);
      return removed.rowCount ? res.status(204).end() : missing();
    }
    if ((creating && (!validDay(date) || typeof menuId !== "string" || typeof menuKey !== "string")) ||
        !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        typeof text !== "string" || !text.trim() || text.trim().length > 500) {
      return res.status(400).json({ error: "메뉴와 별점, 리뷰 내용을 확인해 주세요." });
    }
    const photo = readPhoto(photoBase64);
    if (photoBase64 !== undefined && !photo && (creating || photoBase64 !== null)) {
      return res.status(400).json({ error: "3MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요." });
    }
    const db = database();
    if (!creating) {
      // 사진 필드를 생략하면 유지하고 null이면 제거한다. 식단과 최초 작성 시각은 그대로 둔다.
      const updated = await db.query(
        `UPDATE campus.review SET rating=$3, review_text=$4,
           photo_bytes=CASE WHEN $5 THEN $6 ELSE photo_bytes END,
           photo_type=CASE WHEN $5 THEN $7 ELSE photo_type END
         WHERE request_id=$1 AND author_key=$2`,
        [requestId, authorKey, rating, text.trim(), photoBase64 !== undefined, photo?.bytes ?? null, photo?.type ?? null]);
      return updated.rowCount ? res.json({ saved: true }) : missing();
    }
    // 표시 순서가 바뀐 이전 탭에서 다른 메뉴에 리뷰를 쓰지 않도록 두 식별자를 함께 확인한다.
    const owner = token || randomBytes(32).toString("hex");
    const written = await db.query(
      `INSERT INTO campus.review (request_id, menu_key, rating, review_text, photo_bytes, photo_type,
                                 author_key, offering_day, offering_id)
       SELECT $1,o.menu_key,$2,$3,$7,$8,$9,o.day,o.display_id FROM campus.offering o
       WHERE o.day=$4 AND o.display_id=$5 AND o.menu_key=$6
       ON CONFLICT (request_id) DO NOTHING RETURNING request_id`,
      [requestId, rating, text.trim(), date, menuId, menuKey, photo?.bytes ?? null, photo?.type ?? null, ownerKey(owner)]);
    if (written.rowCount) {
      res.setHeader("Set-Cookie", ownerCookie(owner, host));
      return res.status(201).json({ saved: true });
    }
    // 같은 등록 요청을 재전송해도 기존 글의 작성 권한을 새로 발급하지 않는다.
    const retry = await db.query(
      `SELECT 1 FROM campus.review WHERE request_id=$1 AND menu_key=$2 AND rating=$3 AND review_text=$4
       AND photo_bytes IS NOT DISTINCT FROM $5 AND offering_day=$6 AND offering_id=$7`,
      [requestId, menuKey, rating, text.trim(), photo?.bytes ?? null, date, menuId]);
    return retry.rowCount ? res.json({ saved: true }) : res.status(409).json({ error: "식단을 다시 확인해 주세요." });
  } catch {
    return res.status(503).json({ error: "현재 리뷰 저장소에 연결할 수 없어요." });
  }
};
