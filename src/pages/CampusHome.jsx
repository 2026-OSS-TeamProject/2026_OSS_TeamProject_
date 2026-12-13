import { useEffect, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { LuArrowRight, LuChevronLeft, LuChevronRight, LuMapPin, LuSearch } from "react-icons/lu";
import CampusWeather from "../components/CampusWeather";
import { campusMealClock, diningGuide, diningHours, diningStatus, meals } from "../data/campusDining";
import { rankingWindows } from "../data/campusMenus";
import { campusToday, dateKey, shiftDate, useCampusMenus, validDate } from "../data/useCampusMenus";
import useCampusRanking, { rankingRefreshInterval } from "../data/useCampusRanking";
import useCampusReviews, { sampleReviewsFor } from "../data/useCampusReviews";
import styles from "./CampusHome.module.css";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];
const fullDate = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "UTC" });

export default function CampusHome() {
  const [params, setParams] = useSearchParams();
  const { layout, draftReviews, reviewPreview: showSampleRatings, account } = useOutletContext();
  const compact = layout === "compact";
  const [now, setNow] = useState(() => new Date(Date.now()));
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date(Date.now())), 30_000);
    return () => clearInterval(timer);
  }, []);
  const today = campusToday(now);
  const { time, meal: currentMeal } = campusMealClock(now);
  const mealParam = params.get("meal");
  const meal = meals.includes(mealParam) ? mealParam : currentMeal;
  const selected = params.get("date");
  const selectedDate = validDate(selected) ? selected : today;
  const date = new Date(selectedDate);
  const monday = shiftDate(date, -((date.getUTCDay() + 6) % 7));
  const sunday = shiftDate(monday, 6);
  const startMonth = monday.getUTCMonth() + 1;
  const endMonth = sunday.getUTCMonth() + 1;
  const startYear = monday.getUTCFullYear();
  const endYear = sunday.getUTCFullYear();
  const weekLabel = startYear !== endYear
    ? `${startYear}년 ${startMonth}월 · ${endYear}년 ${endMonth}월`
    : `${startYear}년 ${startMonth === endMonth ? startMonth : `${startMonth}–${endMonth}`}월`;
  const cafeteria = params.get("cafeteria") || "";
  const query = params.get("q") || "";
  const result = useCampusMenus(selectedDate);
  const { byMenu: reviewsByMenu, status: reviewStatus } = useCampusReviews(!showSampleRatings && !!result?.items && !result.error, selectedDate);
  const sampleReviews = showSampleRatings
    ? new Map(result?.items.map((menu, index) => {
      const draft = draftReviews[menu.id];
      return [menu.id, draft ? [draft, ...sampleReviewsFor(index)] : sampleReviewsFor(index)];
    }))
    : null;
  const mealMenus = (result?.items || []).filter((menu) =>
    menu.meal === meal || (!menu.meal && meal !== "아침")
  );
  const ranking = useCampusRanking({
    date: selectedDate === today && mealMenus.length ? today : null,
    meal, items: result?.items, draftReviews, reviewPreview: showSampleRatings,
    refresh: Math.floor(now.getTime() / rankingRefreshInterval),
  });
  const recommendationReady = selectedDate === today && (!rankingWindows[meal] || ranking)
    && (showSampleRatings || reviewStatus !== "loading");
  const cafeterias = [...new Set(mealMenus.map((menu) => menu.cafeteria))];
  const serviceByCafeteria = new Map(cafeterias.map((name) => {
    const hours = diningHours(name, meal);
    return [name, { hours, status: diningStatus(hours, selectedDate === today ? time : null) }];
  }));
  const groups = cafeterias.map((name) => ({
    name,
    menus: mealMenus.filter((menu) =>
      menu.cafeteria === name &&
      [menu.name, ...(menu.components || [])].join(" ").toLowerCase().includes(query.trim().toLowerCase())
    ),
  })).filter(({ name, menus }) => (!cafeteria || name === cafeteria) && menus.length);
  const search = `?${new URLSearchParams({ ...Object.fromEntries(params), date: selectedDate, meal })}`;

  function update(changes, replace = false) {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    setParams(next, { replace });
  }

  let message = "조건에 맞는 메뉴가 없어요.";
  if (!result) message = "스마트캠퍼스 식단을 불러오는 중이에요.";
  else if (result.error) message = "스마트캠퍼스 식단을 불러오지 못했어요.";
  else if (!mealMenus.length) message = "등록된 식단이 없어요.";

  return (
    <main className={compact ? `${styles.campusMain} ${styles.compact}` : styles.campusMain}>
      <section className={styles.schedule} aria-labelledby="daily-menu-title">
        <div className={styles.container}>
          <div className={styles.scheduleHeading}>
            <h1 id="daily-menu-title">{selectedDate === today ? "오늘의 식단" : "날짜별 식단"}</h1>
            <div className={styles.weekControls}>
              <span className={styles.month}>{weekLabel}</span>
              <button type="button" className={styles.secondaryButton} onClick={() => update({ date: today, cafeteria: "" })}>오늘</button>
              <div className={styles.arrows}>
                <button type="button" aria-label="이전 주" onClick={() => update({ date: dateKey(shiftDate(date, -7)), cafeteria: "" })}><LuChevronLeft aria-hidden="true" /></button>
                <button type="button" aria-label="다음 주" onClick={() => update({ date: dateKey(shiftDate(date, 7)), cafeteria: "" })}><LuChevronRight aria-hidden="true" /></button>
              </div>
            </div>
          </div>
          <div className={styles.week} role="group" aria-label="날짜 선택">
            {weekdays.map((day, index) => {
              const dayDate = shiftDate(monday, index);
              const key = dateKey(dayDate);
              return (
                <button
                  key={key} type="button"
                  aria-label={fullDate.format(dayDate)}
                  aria-current={key === today ? "date" : undefined}
                  aria-pressed={key === selectedDate}
                  onClick={() => update({ date: key, cafeteria: "" })}
                >
                  <span>{day}</span>
                  <strong>{dayDate.getUTCDate()}</strong>
                </button>
              );
            })}
          </div>
          <div className={styles.meals} role="group" aria-label="식사 시간">
            {meals.map((item) => (
              <button key={item} type="button" aria-pressed={meal === item} onClick={() => update({ meal: item, cafeteria: "" })}>{item}</button>
            ))}
          </div>
        </div>
      </section>
      <div className={`${styles.container} ${styles.content}`}>
        <section className={styles.menuSection} aria-labelledby="menu-title">
          <div className={styles.menuToolbar}>
            <div className={styles.sectionHeading}>
              <h2 id="menu-title" className={compact ? "sr-only" : undefined}>{meal} 메뉴</h2>
              <label className={styles.search}>
                <LuSearch aria-hidden="true" />
                <input type="search" aria-label="메뉴 검색" placeholder="메뉴 검색" value={query} onChange={(event) => update({ q: event.target.value }, true)} />
              </label>
            </div>
            {!!cafeterias.length && (
              <div className={styles.cafeterias} role="group" aria-label="식당 필터">
                {["", ...cafeterias].map((name) => {
                  const status = serviceByCafeteria.get(name)?.status;
                  return (
                    <button key={name} type="button" aria-pressed={cafeteria === name} onClick={() => update({ cafeteria: name })}>
                      {name || "전체"}
                      {status && <span className={styles.filterStatus}>{status}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {(showSampleRatings || cafeterias.length > 0) && (
            <div className={styles.menuNotes}>
              {cafeterias.length > 0 && <a href={diningGuide}>학기 중 운영시간 기준 · 방학·공휴일 변동 가능</a>}
              {showSampleRatings && <span>샘플 별점 · 화면 확인용 예시</span>}
            </div>
          )}
          {groups.length ? (
            <div className={styles.cafeteriaGrid} data-single={groups.length === 1} role="group" aria-label="식당별 메뉴">
              {groups.map(({ name, menus }) => {
                const { hours } = serviceByCafeteria.get(name);
                return (
                  <section className={styles.menuGroup} key={name}>
                    <div className={styles.cafeteriaHeading}>
                      <h3>{name}</h3>
                      {hours && <span>{hours}</span>}
                      {menus[0].rice && <span>제공되는 밥 · {menus[0].rice}</span>}
                    </div>
                    <ul>
                      {menus.map((menu) => {
                        const reviews = (sampleReviews ?? reviewsByMenu)?.get(menu.id);
                        const average = reviews?.length ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1) : null;
                        const firstReview = !average && Boolean(reviewsByMenu || showSampleRatings);
                        const canWriteFirst = firstReview && (showSampleRatings || account?.user);
                        return (
                          <li key={menu.id}>
                            <Link className={styles.menuRow} to={`/campus/menu/${menu.id}${search}`} state={canWriteFirst ? { writeReview: true } : undefined}>
                              <span className={styles.menuCardBody}>
                                <strong>{menu.name}</strong>
                                {menu.kcal && <small>{menu.kcal} kcal</small>}
                                {menu.components && <span className={styles.mealParts}>{menu.components.join(" · ")}</span>}
                              </span>
                              <span className={styles.menuMeta}>
                                {average || firstReview ? (
                                  <span className={styles.menuReviewSummary}>
                                    <span className={styles.menuScore} data-empty={firstReview || undefined}>
                                      <span className="sr-only">{firstReview ? "아직 별점 없음" : `${showSampleRatings ? "샘플 별점" : "평균 별점"} 5점 만점에 ${average}점`}</span>
                                      <span aria-hidden="true">{firstReview ? "☆ —" : `★ ${average}`}</span>
                                    </span>
                                    <span>리뷰 {reviews?.length ?? 0}개</span>
                                    {canWriteFirst && <span className="sr-only">첫 리뷰 남기기</span>}
                                  </span>
                                ) : <span>{reviewStatus === "error" ? "리뷰 조회 불가" : "리뷰 불러오는 중"}</span>}
                                <LuChevronRight aria-hidden="true" />
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          ) : <p className={styles.empty} role="status">{message}</p>}
        </section>

        <aside className={styles.aside} aria-label="날씨와 식당 안내">
          <CampusWeather menus={recommendationReady ? mealMenus : []} search={search} time={time}
            ranking={ranking?.rows} reviewsByMenu={sampleReviews ?? reviewsByMenu} />
          <Link className={styles.guideLink} to="/campus/dining">
            <LuMapPin aria-hidden="true" />
            <span><strong>식당 안내</strong><small>위치와 운영시간</small></span>
            <LuArrowRight aria-hidden="true" />
          </Link>
        </aside>
      </div>
    </main>
  );
}
