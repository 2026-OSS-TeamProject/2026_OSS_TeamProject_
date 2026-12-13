import { useEffect, useState } from "react";

const sampleRatings = [
  [5, 4, 5, 4, 5], [4, 5, 4], [5, 5, 4, 5, 5], [], [4, 4], [5, 4],
];
const sampleComments = {
  4: ["간이 적당해서 편하게 먹었어요.", "양이 적당하고 무난했어요.", "점심으로 가볍게 먹기 좋았어요."],
  5: ["따뜻할 때 먹으니 맛있었어요.", "다음에 메뉴에 나오면 또 먹을 것 같아요.", "양도 넉넉해서 든든했어요.", "반찬하고 같이 먹으니 더 맛있었어요.", "마지막 한입까지 맛있게 먹었어요."],
};

export function isSampleReviewPreview(params) {
  return process.env.NODE_ENV !== "production" && params.get("ratings") === "sample";
}

export function sampleReviewsFor(index) {
  return (sampleRatings[index % sampleRatings.length] ?? []).map((rating, position) => ({
    rating,
    text: sampleComments[rating][position % sampleComments[rating].length],
  }));
}

export default function useCampusReviews(enabled, date, revision = 0) {
  const [result, setResult] = useState(null);
  const baseUrl = process.env.REACT_APP_BASE_URL?.replace(/\/+$/, "");

  useEffect(() => {
    if (!enabled || !date) return;
    const controller = new AbortController();

    async function loadReviews() {
      const options = { signal: controller.signal };
      async function read(url) {
        const response = await fetch(url, options);
        if (!response.ok) throw new Error("리뷰 조회 실패");
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error("리뷰 형식 오류");
        return rows;
      }
      let reviews;
      let local = true;
      try { reviews = await read(`/api/reviews?date=${date}`); }
      catch (error) {
        if (!baseUrl || controller.signal.aborted) throw error;
        local = false;
        reviews = await read(`${baseUrl}/reviews`);
      }
      if (controller.signal.aborted) return;

      const byMenu = new Map();
      for (const { product_id: menuId, rating, review_text: text, photo_id: photoId, created_at: createdAt, editable_id: editId } of reviews.filter(Boolean)) {
        if (typeof menuId !== "string" || !Number.isInteger(rating) || rating < 1 || rating > 5) continue;
        if (!byMenu.has(menuId)) byMenu.set(menuId, []);
        const id = local && typeof editId === "string" ? editId : null;
        byMenu.get(menuId).push({ id, mine: Boolean(id), rating, text: typeof text === "string" ? text.trim() : "", photoId, createdAt });
      }
      setResult({ date, revision, byMenu, status: "ready" });
    }

    loadReviews().catch(() => {
      if (!controller.signal.aborted) setResult({ date, revision, byMenu: null, status: "error" });
    });
    return () => controller.abort();
  }, [baseUrl, enabled, date, revision]);

  return enabled && result && result.date === date && result.revision === revision
    ? result : { byMenu: null, status: "loading" };
}
