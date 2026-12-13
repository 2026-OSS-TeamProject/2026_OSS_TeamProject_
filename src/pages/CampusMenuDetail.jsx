import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigationType, useOutletContext, useParams } from "react-router-dom";
import { LuArrowLeft } from "react-icons/lu";
import { ReviewLogin } from "../components/CampusAccount";
import CampusReviewForm from "../components/CampusReviewForm";
import CampusReviewActions from "../components/CampusReviewActions";
import CampusReviewPhoto from "../components/CampusReviewPhoto";
import LoungeNutrition from "../components/LoungeNutrition";
import { menuFacts } from "../data/campusDining";
import { useCampusMenus, validDate } from "../data/useCampusMenus";
import useCampusReviews, { sampleReviewsFor } from "../data/useCampusReviews";
import styles from "./CampusHome.module.css";

const reviewTimeParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

// 리뷰를 쓴 한국 시각을 "12-10 12:34"처럼 보여 준다.
function reviewTime(value) {
  const time = new Date(value);
  if (!value || Number.isNaN(time.getTime())) return null;
  const part = Object.fromEntries(reviewTimeParts.formatToParts(time).map(({ type, value }) => [type, value]));
  return `${part.month}-${part.day} ${part.hour}:${part.minute}`;
}

function openReviewDialog(dialog, draft) {
  const form = dialog.querySelector("form");
  form.reset();
  form.elements.rating.value = draft?.rating ?? "";
  form.elements.review.value = draft?.text ?? "";
  dialog.showModal();
}

export default function CampusMenuDetail() {
  const { menuId } = useParams();
  const { search } = useLocation();
  const { account } = useOutletContext();
  const date = menuId.slice(0, 10);
  const hasDate = validDate(date);
  const result = useCampusMenus(hasDate ? date : null);
  const menuIndex = result?.items.findIndex((item) => item.id === menuId) ?? -1;
  const menu = result?.items[menuIndex];
  const facts = menu ? menuFacts(menu) : "";
  const backParams = new URLSearchParams(search);
  if (!backParams.has("date") && hasDate) backParams.set("date", date);
  if (!backParams.has("meal") && menu?.meal) backParams.set("meal", menu.meal);
  const back = { pathname: "/campus", search: backParams.toString() };

  let status = "메뉴를 불러오는 중이에요.";
  if (result?.error) status = "스마트캠퍼스 식단을 불러오지 못했어요.";
  else if (result || !hasDate) status = "해당 메뉴를 찾을 수 없어요.";

  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <Link className={styles.textLink} to={back}><LuArrowLeft aria-hidden="true" /> 식단으로 돌아가기</Link>
        {menu ? (
          <>
            <header className={styles.detailHeading}>
              <p className={styles.eyebrow}>{menu.cafeteria} · <time dateTime={date}>{date}</time>{menu.meal && ` · ${menu.meal}`}</p>
              <h1>{menu.name}</h1>
              {facts && <p className={styles.description}>{facts}</p>}
              {menu.components && <ul className={styles.mealComponents}>{menu.components.map((part, i) => <li key={i}>{part}</li>)}</ul>}
              {menu.rice && <p className={styles.description}>제공되는 밥 · {menu.rice}</p>}
            </header>
            {menu.cafeteria === "한동라운지" && !/곱[배빼베]기/.test(menu.name.split("/")[0]) && (
              <LoungeNutrition key={menu.name} name={menu.name} />
            )}
            <MenuReviews key={account?.user?.id} menu={menu} menuIndex={menuIndex} />
          </>
        ) : <p className={styles.empty} role="status">{status}</p>}
      </div>
    </main>
  );
}

function MenuReviews({ menu, menuIndex }) {
  const { state, key } = useLocation();
  const navigationType = useNavigationType();
  const { draftReviews, saveDraft, reviewPreview: showSampleReviews, account } = useOutletContext();
  const canWrite = showSampleReviews || Boolean(account?.user);
  const menuId = menu.id;
  const date = menuId.slice(0, 10);
  const [lastSave, setLastSave] = useState(null);
  const { byMenu, status: reviewStatus } = useCampusReviews(!showSampleReviews, date, lastSave?.revision);
  const draft = showSampleReviews ? draftReviews[menuId] : undefined;
  const savedReviews = byMenu ? byMenu.get(menuId) : lastSave?.menuId === menuId && lastSave.reviews;
  const listedReviews = showSampleReviews ? sampleReviewsFor(menuIndex) : savedReviews || [];
  const reviews = draft ? [draft, ...listedReviews] : listedReviews;
  function refreshReviews(rows) {
    setLastSave(previous => ({ menuId, reviews: rows, revision: (previous?.revision ?? 0) + 1 }));
  }
  const dialog = useRef(null);
  const openedEntry = useRef(null);
  useEffect(() => {
    if (!canWrite || navigationType !== "PUSH" || !state?.writeReview || openedEntry.current === key) return;
    openedEntry.current = key;
    openReviewDialog(dialog.current, draft);
  }, [canWrite, navigationType, state, key, draft]);

  return (
    <>
      <section className={styles.detailReviews} aria-labelledby="menu-reviews">
        <div className={styles.sectionHeading}>
          <h2 id="menu-reviews">리뷰{reviews.length > 0 && ` ${reviews.length}개`}</h2>
          {canWrite ? (
            <button className={styles.writeReview} type="button" aria-haspopup="dialog" onClick={() => openReviewDialog(dialog.current, draft)}>
              {draft ? "리뷰 수정" : reviews.length === 0 && (byMenu || showSampleReviews) ? "첫 리뷰 남기기" : "리뷰 작성"}
            </button>
          ) : <ReviewLogin account={account}>로그인 후 리뷰 작성</ReviewLogin>}
        </div>
        {showSampleReviews && <p className={styles.description}>샘플 리뷰 · 화면 확인용 예시</p>}
        {reviews.length > 0 ? (
          <ul className={styles.reviewList}>
            {reviews.map(({ id, rating, text, mine, photo, photoId, createdAt }, index) => (
              <li key={id ?? index}>
                <span className={styles.menuRating} aria-label={`별점 5점 만점에 ${rating}점`}>★ {rating.toFixed(1)}</span>
                {canWrite && mine && <span className={styles.ownReview}>내 리뷰</span>}
                {reviewTime(createdAt) && <time className={styles.reviewTime} dateTime={createdAt}>{reviewTime(createdAt)}</time>}
                {text && <p>{text}</p>}
                {(photo || photoId) && <CampusReviewPhoto photo={photo} photoId={photoId} />}
                {account?.user && !showSampleReviews && id && (
                  <CampusReviewActions menu={menu} review={reviews[index]} onChange={next =>
                    refreshReviews(next ? reviews.map(row => row.id === id ? next : row) : reviews.filter(row => row.id !== id))} />
                )}
              </li>
            ))}
          </ul>
        ) : <p className={styles.empty}>{byMenu || showSampleReviews ? "아직 작성된 리뷰가 없어요." : reviewStatus === "error" ? "리뷰 정보를 확인할 수 없어요." : "리뷰를 불러오는 중이에요."}</p>}
      </section>
      {canWrite && (
        <CampusReviewForm
          key={menu.id}
          dialogRef={dialog}
          menu={menu}
          draft={draft}
          preview={showSampleReviews}
          onSave={showSampleReviews ? (review) => saveDraft(menu, review) : (review) => refreshReviews([review, ...reviews])}
        />
      )}
    </>
  );
}
