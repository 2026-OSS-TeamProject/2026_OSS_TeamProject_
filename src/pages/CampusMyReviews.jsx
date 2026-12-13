import { useEffect, useState } from "react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import CampusReviewPhoto from "../components/CampusReviewPhoto";
import CampusReviewActions from "../components/CampusReviewActions";
import { ReviewLogin } from "../components/CampusAccount";
import styles from "./CampusHome.module.css";

export default function CampusMyReviews() {
  const { account, reviewPreview } = useOutletContext();
  if (!reviewPreview && !account?.user) {
    return (
      <main className={styles.subpage}>
        <div className={styles.container}>
          <h1>나의 리뷰</h1>
          <div className={styles.rankingEmpty}>
            <ReviewLogin account={account}>로그인하고 내 리뷰 보기</ReviewLogin>
          </div>
        </div>
      </main>
    );
  }
  return <MyReviewList key={account?.user?.id} />;
}

function MyReviewList() {
  const { search } = useLocation();
  const { draftReviews, deleteDraft, reviewPreview, onSignedOut } = useOutletContext();
  const [saved, setSaved] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const reviews = reviewPreview ? Object.values(draftReviews).reverse() : saved?.rows ?? [];
  const [confirming, setConfirming] = useState(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (reviewPreview) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const response = await fetch("/api/reviews?mine=1", { signal });
      if (signal.aborted) return;
      if (response.status === 401) return onSignedOut();
      if (!response.ok) throw new Error("reviews");
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("reviews");
      if (!signal.aborted) setSaved({ rows });
    }
    load().catch(() => {
      if (!signal.aborted) setSaved({ error: true });
    });
    return () => controller.abort();
  }, [reviewPreview, attempt, onSignedOut]);

  function changeReview(id, next) {
    setSaved(({ rows }) => ({ rows: next ? rows.map(row => row.id === id ? next : row) : rows.filter(row => row.id !== id) }));
    setNotice(next ? "리뷰를 수정했어요." : "리뷰를 삭제했어요.");
  }

  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <h1>나의 리뷰</h1>
        <p className={styles.description}>
          {reviewPreview ? "미리보기 리뷰는 새로고침하면 사라져요." : "현재 학교 계정으로 작성한 리뷰를 수정하거나 삭제할 수 있어요."}
        </p>
        {notice && <p className={styles.description} role="status">{notice}</p>}
        {reviews.length > 0 ? (
          <ul className={`${styles.reviewList} ${styles.myReviewList}`} aria-label="내가 작성한 리뷰">
            {reviews.map(review => {
              const { id, menu, rating, text, photo, photoId } = review;
              const detail = { pathname: `/campus/menu/${menu.id}`, search };
              const date = menu.date ?? menu.id?.slice(0, 10);
              return (
                <li key={id ?? menu.id}>
                  <div className={styles.myReviewHeading}>
                    <h2>{menu.id ? <Link className={styles.textLink} to={detail}>{menu.name}</Link> : menu.name}</h2>
                    <span className={styles.menuRating}>★ {rating.toFixed(1)}</span>
                  </div>
                  <p className={styles.eyebrow}>{menu.cafeteria} · <time dateTime={date}>{date}</time></p>
                  <p>{text}</p>
                  {(photo || photoId) && <CampusReviewPhoto photo={photo} photoId={photoId} />}
                  {!reviewPreview ? (
                    <CampusReviewActions menu={menu} review={review} onChange={next => changeReview(id, next)} />
                  ) : confirming === menu.id ? (
                    <div className={styles.myReviewActions} role="group" aria-label={`${menu.name} 리뷰 삭제 확인`}>
                      <span>이 리뷰를 삭제할까요?</span>
                      <button type="button" className={styles.secondaryButton} onClick={() => setConfirming(null)}>취소</button>
                      <button type="button" className={styles.secondaryButton} onClick={() => {
                        deleteDraft(menu.id);
                        setConfirming(null);
                        setNotice("리뷰를 삭제했어요.");
                      }}>삭제 확인</button>
                    </div>
                  ) : (
                    <div className={styles.myReviewActions}>
                      <Link className={styles.secondaryButton} to={detail} state={{ writeReview: true }} aria-label={`${menu.name} 리뷰 수정`}>수정</Link>
                      <button type="button" className={styles.secondaryButton} onClick={() => {
                        setNotice("");
                        setConfirming(menu.id);
                      }} aria-label={`${menu.name} 리뷰 삭제`}>삭제</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={styles.rankingEmpty}>
            <p role="status">{reviewPreview || saved?.rows ? "아직 작성한 리뷰가 없어요."
              : saved?.error ? "리뷰를 불러오지 못했어요." : "리뷰를 불러오는 중이에요."}</p>
            {!reviewPreview && saved?.error && (
              <button className={styles.secondaryButton} type="button" onClick={() => {
                setSaved(null);
                setAttempt(value => value + 1);
              }}>다시 시도</button>
            )}
            <Link className={styles.secondaryButton} to={{ pathname: "/campus", search }}>식단 보기</Link>
          </div>
        )}
      </div>
    </main>
  );
}
