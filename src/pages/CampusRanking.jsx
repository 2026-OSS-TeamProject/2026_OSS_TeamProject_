import { useEffect, useState } from "react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import { fetchCampusMenus } from "../data/campusMenus";
import { campusToday, dateKey, shiftDate } from "../data/useCampusMenus";
import { sampleReviewsFor } from "../data/useCampusReviews";
import styles from "./CampusHome.module.css";

async function previewRanking(today, start, end, drafts, signal) {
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
  try {
    const menus = await fetchCampusMenus(today, signal);
    const sampled = new Set();
    menus.forEach((menu, index) => {
      const key = menu.menuKey || menu.id;
      if (!sampled.has(key)) add(menu, sampleReviewsFor(index));
      sampled.add(key);
    });
  } catch {
    message = "일부 식단을 불러오지 못했어요.";
  }
  for (const review of Object.values(drafts)) {
    const day = campusToday(new Date(review.createdAt));
    if (day >= start && day <= end) add(review.menu, [review]);
  }
  const rows = Array.from(groups.values(), group => ({ ...group, average: group.total / group.count }));
  rows.sort((a, b) => b.average - a.average || b.count - a.count || a.menuKey.localeCompare(b.menuKey));
  return { rows, message };
}

export default function CampusRanking() {
  const { search } = useLocation();
  const { draftReviews, reviewPreview } = useOutletContext();
  const [result, setResult] = useState(null);
  const today = campusToday(new Date(Date.now()));
  const date = new Date(today);
  const monday = shiftDate(date, -((date.getUTCDay() + 6) % 7));
  const start = dateKey(monday);
  const end = dateKey(shiftDate(monday, 6));

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (reviewPreview) return previewRanking(today, start, end, draftReviews, controller.signal);
      const response = await fetch(`/api/ranking?week=${start}`, { signal: controller.signal });
      if (!response.ok) throw new Error("ranking");
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("ranking");
      return { rows };
    }
    function update(value) {
      if (!controller.signal.aborted) setResult({ ...value, start, reviewPreview });
    }
    load().then(update).catch(() => update({ rows: [], message: "주간 랭킹을 불러올 수 없어요." }));
    return () => controller.abort();
  }, [today, start, end, draftReviews, reviewPreview]);

  const current = result?.start === start && result.reviewPreview === reviewPreview ? result : null;
  const message = current ? current.message || "이번 주에 리뷰가 등록된 메뉴가 없어요." : "리뷰를 불러오는 중이에요.";

  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <h1>리뷰 랭킹</h1>
        <p className={styles.description}>이번 주 작성된 리뷰 · {start} ~ {end} (한국 시간) · 평균 별점순, 동점이면 리뷰 수순</p>
        {reviewPreview && <p className={styles.description}>샘플 별점 · 화면 확인용 예시</p>}
        {current?.rows.length ? (
          <>
            {current.message && <p className={styles.description} role="status">{current.message}</p>}
            <div className={styles.tableWrap}>
              <table aria-label="이번 주 인기 메뉴">
                <thead><tr>
                  <th scope="col">순위</th><th scope="col">메뉴</th>
                  <th scope="col">평균 별점</th><th scope="col">리뷰 수</th>
                </tr></thead>
                <tbody>
                  {current.rows.map(({ menuKey, id, name, cafeteria, meal, average, count }, index) => (
                    <tr key={menuKey}>
                      <td>{index + 1}</td>
                      <th scope="row">
                        {id ? <Link className={styles.textLink} to={{ pathname: `/campus/menu/${id}`, search }}>{name}</Link> : name}
                        <p className={styles.eyebrow}>{cafeteria}{id && <> · <time dateTime={id.slice(0, 10)}>{id.slice(5, 10)}</time></>}{meal && ` · ${meal}`}</p>
                      </th>
                      <td>{average.toFixed(1)} / 5</td>
                      <td>{count}개</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className={styles.rankingEmpty}>
            <p role="status">{message}</p>
            <Link className={styles.secondaryButton} to={{ pathname: "/campus", search }}>식단 보기</Link>
          </div>
        )}
      </div>
    </main>
  );
}
