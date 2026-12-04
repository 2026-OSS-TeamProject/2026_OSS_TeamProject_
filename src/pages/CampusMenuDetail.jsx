import { useEffect, useRef } from "react";
import { Link, useLocation, useOutletContext, useParams } from "react-router-dom";
import { LuArrowLeft } from "react-icons/lu";
import CampusReviewForm from "../components/CampusReviewForm";
import CampusReviewPhoto from "../components/CampusReviewPhoto";
import { menuFacts } from "../data/campusDining";
import { useCampusMenus, validDate } from "../data/useCampusMenus";
import useCampusReviews, { sampleReviewsFor } from "../data/useCampusReviews";
import styles from "./CampusHome.module.css";

function openReviewDialog(dialog, draft) {
  const form = dialog.querySelector("form");
  form.reset();
  form.elements.rating.value = draft?.rating ?? "";
  form.elements.review.value = draft?.text ?? "";
  dialog.showModal();
}

export default function CampusMenuDetail() {
  const { menuId } = useParams();
  const { search, state, key } = useLocation();
  const { draftReviews, saveDraft, reviewPreview: showSampleReviews } = useOutletContext();
  const date = menuId.slice(0, 10);
  const hasDate = validDate(date);
  const result = useCampusMenus(hasDate ? date : null);
  const menuIndex = result?.items.findIndex((item) => item.id === menuId) ?? -1;
  const menu = result?.items[menuIndex];
  const facts = menu ? menuFacts(menu) : "";
  const backParams = new URLSearchParams(search);
  const reviewsByMenu = useCampusReviews(!showSampleReviews);
  const draft = showSampleReviews ? draftReviews[menuId] : undefined;
  const listedReviews = showSampleReviews ? sampleReviewsFor(menuIndex) : reviewsByMenu?.get(menuId) ?? [];
  const reviews = draft ? [draft, ...listedReviews] : listedReviews;
  const dialog = useRef(null);
  const openedEntry = useRef(null);
  useEffect(() => {
    if (!state?.writeReview || !menu || openedEntry.current === key) return;
    openedEntry.current = key;
    openReviewDialog(dialog.current, draft);
  }, [state, key, menu, draft]);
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
              {menu.sides && <p className={styles.description}>{menu.sides}</p>}
            </header>
            <section className={styles.detailReviews} aria-labelledby="menu-reviews">
              <div className={styles.sectionHeading}>
                <h2 id="menu-reviews">리뷰{reviews.length > 0 && ` ${reviews.length}개`}</h2>
                <button className={styles.writeReview} type="button" aria-haspopup="dialog" onClick={() => openReviewDialog(dialog.current, draft)}>
                  {draft ? "리뷰 수정" : reviews.length === 0 && (reviewsByMenu || showSampleReviews) ? "첫 리뷰 남기기" : "리뷰 작성"}
                </button>
              </div>
              {showSampleReviews && <p className={styles.description}>샘플 리뷰 · 화면 확인용 예시</p>}
              {reviews.length > 0 ? (
                <ul className={styles.reviewList}>
                  {reviews.map(({ rating, text, mine, photo }, index) => (
                    <li key={index}>
                      <span className={styles.menuRating} aria-label={`별점 5점 만점에 ${rating}점`}>★ {rating.toFixed(1)}</span>
                      {mine && <span className={styles.ownReview}>내 리뷰</span>}
                      {text && <p>{text}</p>}
                      {photo && <CampusReviewPhoto photo={photo} />}
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.empty}>{reviewsByMenu || showSampleReviews ? "아직 작성된 리뷰가 없어요." : "리뷰 정보를 확인할 수 없어요."}</p>}
            </section>
            <CampusReviewForm
              key={menu.id}
              dialogRef={dialog}
              menu={menu}
              draft={draft}
              onSave={showSampleReviews ? (review) => saveDraft(menu, review) : undefined}
            />
          </>
        ) : <p className={styles.empty} role="status">{status}</p>}
      </div>
    </main>
  );
}
