import { useEffect, useState } from "react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import { fetchCampusMenus } from "../data/campusMenus";
import { campusToday, dateKey, shiftDate, validDate } from "../data/useCampusMenus";
import useCampusReviews, { sampleReviewsFor } from "../data/useCampusReviews";
import styles from "./CampusHome.module.css";

export default function CampusRanking() {
  const { search } = useLocation();
  const { draftReviews, reviewPreview } = useOutletContext();
  const reviewsByMenu = useCampusReviews(!reviewPreview);
  const [menuResult, setMenuResult] = useState(null);
  const today = campusToday(new Date(Date.now()));
  const date = new Date(today);
  const monday = shiftDate(date, -((date.getUTCDay() + 6) % 7));
  const start = dateKey(monday);
  const end = dateKey(shiftDate(monday, 6));
  const reviewedIds = reviewPreview ? Object.keys(draftReviews) : [...(reviewsByMenu?.keys() ?? [])];
  const reviewedDates = reviewedIds.map((id) => id.slice(0, 10))
    .filter((day) => day >= start && day <= end && validDate(day));
  const datesKey = [...new Set(reviewPreview ? [today, ...reviewedDates] : reviewedDates)].sort().join(",");

  useEffect(() => {
    if (!datesKey) return;
    const controller = new AbortController();
    const requests = datesKey.split(",").map((day) => fetchCampusMenus(day, controller.signal));

    Promise.allSettled(requests).then((results) => {
      if (controller.signal.aborted) return;
      setMenuResult({ datesKey, results });
    });

    return () => controller.abort();
  }, [datesKey]);

  const results = menuResult?.datesKey === datesKey ? menuResult.results : null;
  const menuErrors = results?.filter(({ status }) => status === "rejected").length ?? 0;
  const ranking = (results ?? []).flatMap((result) => {
    if (result.status === "rejected") return [];

    return result.value.flatMap((menu, index) => {
      const draft = draftReviews[menu.id];
      const reviews = reviewPreview
        ? [...(draft ? [draft] : []), ...sampleReviewsFor(index)]
        : reviewsByMenu?.get(menu.id) ?? [];
      if (!reviews.length) return [];

      const average = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
      return [{ menu, average, count: reviews.length }];
    });
  }).sort((a, b) => b.average - a.average || b.count - a.count || a.menu.id.localeCompare(b.menu.id));

  let message = "이번 주에 리뷰가 등록된 메뉴가 없어요.";
  if (!reviewPreview && reviewsByMenu === undefined) message = "리뷰를 불러오는 중이에요.";
  else if (!reviewPreview && reviewsByMenu === null) message = "리뷰를 불러올 수 없어요.";
  else if (datesKey && !results) message = "식단을 불러오는 중이에요.";
  else if (menuErrors) message = "일부 식단을 불러오지 못했어요.";

  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <h1>리뷰 랭킹</h1>
        <p className={styles.description}>이번 주 식단 · {start} ~ {end} · 평균 별점순, 동점이면 리뷰 수순</p>
        {reviewPreview && <p className={styles.description}>샘플 별점 · 화면 확인용 예시</p>}
        {ranking.length ? (
          <>
            {menuErrors > 0 && <p className={styles.description} role="status">{message}</p>}
            <div className={styles.tableWrap}>
              <table aria-label="이번 주 인기 메뉴">
                <thead>
                  <tr>
                    <th scope="col">순위</th>
                    <th scope="col">메뉴</th>
                    <th scope="col">평균 별점</th>
                    <th scope="col">리뷰 수</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.map(({ menu, average, count }, index) => {
                    const menuDate = menu.id.slice(0, 10);
                    return (
                      <tr key={menu.id}>
                        <td>{index + 1}</td>
                        <th scope="row">
                          <Link className={styles.textLink} to={{ pathname: `/campus/menu/${menu.id}`, search }}>{menu.name}</Link>
                          <p className={styles.eyebrow}>{menu.cafeteria} · <time dateTime={menuDate}>{menuDate.slice(5)}</time>{menu.meal && ` · ${menu.meal}`}</p>
                        </th>
                        <td>{average.toFixed(1)} / 5</td>
                        <td>{count}개</td>
                      </tr>
                    );
                  })}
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
