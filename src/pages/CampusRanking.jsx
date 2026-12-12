import { useEffect, useState } from "react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import { fetchCampusMenus, rankingWindows } from "../data/campusMenus";
import { campusMealClock } from "../data/campusDining";
import { campusToday, dateKey, shiftDate } from "../data/useCampusMenus";
import { sampleReviewsFor } from "../data/useCampusReviews";
import styles from "./CampusHome.module.css";

const score = (total, count) => (total + 6) / (count + 2);
const refreshInterval = 10 * 60 * 1000;

// 실시간 집계: 지금 시간대의 끼니만 보여 준다. 점심 시간 전에는 전날 저녁, 저녁 시간 전에는 오늘 점심 결과다.
function defaultRanking(now) {
  const today = campusToday(now);
  const { time } = campusMealClock(now);
  if (time < rankingWindows.점심[0]) return { date: dateKey(shiftDate(new Date(today), -1)), meal: "저녁" };
  return { date: today, meal: time < rankingWindows.저녁[0] ? "점심" : "저녁" };
}

function windowStatus(date, meal, now) {
  const [start, end] = rankingWindows[meal];
  const current = `${campusToday(now)} ${campusMealClock(now).time}`;
  if (current < `${date} ${start}`) return "집계 전";
  return current < `${date} ${end}` ? "집계 중" : "마감";
}

async function previewRanking(date, meal, drafts, signal) {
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
    const menus = (await fetchCampusMenus(date, signal)).filter(menu => !menu.meal || menu.meal === meal);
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
  const rows = Array.from(groups.values(), group => ({
    ...group, average: group.total / group.count, score: score(group.total, group.count),
  }));
  rows.sort((a, b) => b.score - a.score || b.count - a.count || a.menuKey.localeCompare(b.menuKey));
  return { rows: rows.slice(0, 5), message };
}

export default function CampusRanking() {
  const { search } = useLocation();
  const { draftReviews, reviewPreview } = useOutletContext();
  const [refresh, setRefresh] = useState(0);
  const now = new Date(Date.now());
  const { date, meal } = defaultRanking(now);
  const [start, end] = rankingWindows[meal];
  const [result, setResult] = useState(null);

  // 열어 둔 동안 10분마다 지금 시각의 끼니를 다시 계산하고 랭킹을 새로 불러온다.
  useEffect(() => {
    const timer = setInterval(() => setRefresh(count => count + 1), refreshInterval);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (reviewPreview) return previewRanking(date, meal, draftReviews, controller.signal);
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
  }, [date, meal, draftReviews, reviewPreview, refresh]);

  const current = result?.date === date && result.meal === meal && result.reviewPreview === reviewPreview ? result : null;
  const message = current ? current.message || "이 시간에 작성된 리뷰가 없어요." : "리뷰를 불러오는 중이에요.";

  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <h1>리뷰 랭킹</h1>
        <p className={styles.description}>
          {date.slice(5)} {meal} · {start}–{end} 사이 작성된 리뷰 · {windowStatus(date, meal, now)}
        </p>
        <p className={styles.description}>리뷰가 많고 별점이 높을수록 위로 올라가요</p>
        {reviewPreview && <p className={styles.description}>샘플 별점 · 화면 확인용 예시</p>}
        {current?.rows.length ? (
          <>
            {current.message && <p className={styles.description} role="status">{current.message}</p>}
            <div className={styles.tableWrap}>
              <table aria-label={`${meal} 인기 메뉴`}>
                <thead><tr>
                  <th scope="col">순위</th><th scope="col">메뉴</th>
                  <th scope="col">평균 별점 / 리뷰 수</th>
                </tr></thead>
                <tbody>
                  {current.rows.map(({ menuKey, id, name, cafeteria, average, count }, index) => (
                    <tr key={menuKey}>
                      <td>{index + 1}</td>
                      <th scope="row">
                        {id ? <Link className={styles.textLink} to={{ pathname: `/campus/menu/${id}`, search }}>{name}</Link> : name}
                        <p className={styles.eyebrow}>{cafeteria}</p>
                      </th>
                      <td>{average.toFixed(1)} / {count}개</td>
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
