import { useEffect, useState } from "react";
import { fetchCampusMenus, rankingWindows } from "./campusMenus";
import { campusMealClock } from "./campusDining";
import { campusToday } from "./useCampusMenus";
import { sampleReviewsFor } from "./useCampusReviews";

export const rankingRefreshInterval = 10 * 60 * 1000;

// 서버의 mealRanking과 같은 보정 평균과 동점 기준을 쓴다. 리뷰가 없는 메뉴는 순위에서 뺀다.
export function rankByRating(groups) {
  return Array.from(groups)
    .filter(group => group.count > 0)
    .map(group => ({
      ...group, average: group.total / group.count, score: (group.total + 6) / (group.count + 2),
    }))
    .sort((a, b) => b.score - a.score || b.count - a.count || a.menuKey.localeCompare(b.menuKey));
}

async function previewRanking(date, meal, drafts, signal, items) {
  const [start, end] = rankingWindows[meal];
  const groups = new Map();
  function add(menu, reviews) {
    if (!reviews.length) return;
    const key = menu.menuKey || menu.id;
    const group = groups.get(key) || { ...menu, menuKey: key, total: 0, count: 0 };
    group.total += reviews.reduce((sum, review) => sum + review.rating, 0);
    group.count += reviews.length;
    groups.set(key, group);
  }

  let message;
  const served = new Set();
  try {
    const menus = (items ?? await fetchCampusMenus(date, signal)).filter(menu => !menu.meal || menu.meal === meal);
    menus.forEach((menu, index) => {
      const key = menu.menuKey || menu.id;
      if (!served.has(key)) add(menu, sampleReviewsFor(index));
      served.add(key);
    });
  } catch {
    message = "일부 식단을 불러오지 못했어요.";
  }
  for (const review of Object.values(drafts)) {
    const written = new Date(review.createdAt);
    const time = `${campusToday(written)} ${campusMealClock(written).time}`;
    if (served.has(review.menu.menuKey || review.menu.id) && time >= `${date} ${start}` && time < `${date} ${end}`) {
      add(review.menu, [review]);
    }
  }
  const rows = rankByRating(groups.values());
  return { rows: rows.slice(0, 5), message };
}

// 랭킹 화면과 홈의 추천이 같은 끼니의 순위와 샘플 데이터를 사용한다.
export default function useCampusRanking({ date, meal, refresh, draftReviews, reviewPreview, items }) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!date || !rankingWindows[meal]) return;
    const controller = new AbortController();
    async function load() {
      if (reviewPreview) return previewRanking(date, meal, draftReviews, controller.signal, items);
      const response = await fetch(`/api/ranking?date=${date}&meal=${meal}`, { signal: controller.signal });
      if (!response.ok) throw new Error("ranking");
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("ranking");
      return { rows };
    }
    function update(value) {
      if (!controller.signal.aborted) setResult({ ...value, date, meal, reviewPreview });
    }
    load().then(update).catch(() => update({ rows: [], message: "랭킹을 불러올 수 없어요." }));
    return () => controller.abort();
  }, [date, meal, draftReviews, reviewPreview, refresh, items]);

  return result && result.date === date && result.meal === meal && result.reviewPreview === reviewPreview ? result : null;
}
