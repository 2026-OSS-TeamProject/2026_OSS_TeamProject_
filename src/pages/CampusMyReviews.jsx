import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import CampusReviewForm from "../components/CampusReviewForm";
import CampusReviewPhoto from "../components/CampusReviewPhoto";
import styles from "./CampusHome.module.css";

export default function CampusMyReviews() {
  const context = useOutletContext();
  // 계정이 바뀌면 이전 목록과 수정 창, 삭제 확인 상태도 함께 비운다.
  return <MyReviews key={context.reviewPreview ? "preview" : `account:${context.account?.user?.id ?? ""}`} {...context} />;
}

function MyReviews({ draftReviews, deleteDraft, reviewPreview, account, onSignedOut }) {
  const { search } = useLocation();
  const accountId = !reviewPreview && account?.user?.id;
  const [current, setCurrent] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const dialog = useRef(null);
  const [editing, setEditing] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const deletion = useRef(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (editing) dialog.current.showModal();
  }, [editing]);

  useEffect(() => () => deletion.current?.abort(), []);

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const response = await fetch("/api/reviews?mine=1", { signal });
      if (signal.aborted) return;
      if (response.status === 401) return onSignedOut();
      if (!response.ok) throw new Error("reviews");
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("reviews");
      if (!signal.aborted) setCurrent({ rows });
    }
    load().catch(() => {
      if (!signal.aborted) setCurrent({ error: true });
    });
    return () => controller.abort();
  }, [accountId, onSignedOut, attempt]);

  function saveChanges(changes) {
    setCurrent(({ rows }) => ({ rows: rows.map(row => row.id === editing.id ? { ...row, ...changes } : row) }));
    setEditing(null);
    setNotice("리뷰를 수정했어요.");
  }

  async function removeReview(id) {
    if (deletion.current) return;
    if (reviewPreview) {
      deleteDraft(id);
      setConfirming(null);
      setNotice("리뷰를 삭제했어요.");
      return;
    }
    const controller = new AbortController();
    deletion.current = controller;
    setDeleting(true);
    setNotice("");
    try {
      const response = await fetch(`/api/reviews?id=${encodeURIComponent(id)}`, {
        method: "DELETE", signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.status === 401) return onSignedOut();
      if (!response.ok && response.status !== 404) throw new Error("delete");
      setCurrent(({ rows }) => ({ rows: rows.filter(row => row.id !== id) }));
      setConfirming(null);
      setNotice(response.ok ? "리뷰를 삭제했어요." : "이미 내 목록에 없는 리뷰예요.");
    } catch {
      setNotice("리뷰를 삭제하지 못했어요. 다시 시도해 주세요.");
    } finally {
      deletion.current = null;
      setDeleting(false);
    }
  }

  const reviews = reviewPreview ? Object.values(draftReviews).reverse() : current?.rows ?? [];
  let message = "아직 작성한 리뷰가 없어요.";
  if (!reviewPreview) {
    if (account === undefined) message = "로그인 상태를 확인하고 있어요.";
    else if (!account) message = "로그인 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.";
    else if (!account.enabled) message = "현재 학교 계정 로그인을 사용할 수 없어요. 리뷰는 각 메뉴에서 볼 수 있어요.";
    else if (!accountId) message = "학교 계정으로 로그인하면 그 계정으로 작성한 리뷰를 볼 수 있어요.";
    else if (!current) message = "리뷰를 불러오는 중이에요.";
    else if (current.error) message = "리뷰를 불러오지 못했어요.";
  }

  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <h1>나의 리뷰</h1>
        {reviewPreview && <p className={styles.description}>미리보기 리뷰는 새로고침하면 사라져요.</p>}
        {notice && <p className={styles.description} role="status">{notice}</p>}
        {reviews.length > 0 ? (
          <ul className={`${styles.reviewList} ${styles.myReviewList}`} aria-label="내가 작성한 리뷰">
            {reviews.map(review => {
              const { menu, rating, text, photo, photoId, createdAt } = review;
              const id = reviewPreview ? menu.id : review.id;
              const detail = { pathname: `/campus/menu/${menu.id}`, search };
              const date = menu.date ?? menu.id?.slice(0, 10);
              return (
                <li key={id}>
                  <div className={styles.myReviewHeading}>
                    <h2>{menu.id ? <Link className={styles.textLink} to={detail}>{menu.name}</Link> : menu.name}</h2>
                    <span className={styles.menuRating}>★ {rating.toFixed(1)}</span>
                  </div>
                  <p className={styles.eyebrow}>{menu.cafeteria} · <time dateTime={date}>{date}</time> 식단</p>
                  <p>{text}</p>
                  {(photo || photoId) && <CampusReviewPhoto photo={photo} photoId={photoId} />}
                  {createdAt && <time className={styles.reviewTime} dateTime={createdAt}>
                    {new Date(createdAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" })} 작성
                  </time>}
                  {confirming === id ? (
                    <div className={styles.myReviewActions} role="group" aria-label={`${menu.name} 리뷰 삭제 확인`}>
                      <span>이 리뷰를 삭제할까요?</span>
                      <button type="button" className={styles.secondaryButton} disabled={deleting} onClick={() => setConfirming(null)}>취소</button>
                      <button type="button" className={styles.secondaryButton} disabled={deleting} onClick={() => removeReview(id)}>
                        {deleting ? "삭제 중…" : "삭제 확인"}
                      </button>
                    </div>
                  ) : (
                    <div className={styles.myReviewActions}>
                      {reviewPreview ? (
                        <Link className={styles.secondaryButton} to={detail} state={{ writeReview: true }} aria-label={`${menu.name} 리뷰 수정`}>수정</Link>
                      ) : (
                        <button type="button" className={styles.secondaryButton} disabled={deleting} aria-haspopup="dialog"
                          aria-label={`${menu.name} 리뷰 수정`} onClick={() => {
                            setNotice("");
                            setConfirming(null);
                            setEditing(review);
                          }}>수정</button>
                      )}
                      <button type="button" className={styles.secondaryButton} disabled={deleting} onClick={() => {
                        setNotice("");
                        setConfirming(id);
                      }} aria-label={`${menu.name} 리뷰 삭제`}>삭제</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={styles.rankingEmpty}>
            <p role="status">{message}</p>
            {!reviewPreview && account?.enabled && !accountId && (
              <a className={styles.secondaryButton} href="/api/auth?action=login&returnTo=reviews">학교 계정으로 로그인</a>
            )}
            {current?.error && (
              <button type="button" className={styles.secondaryButton} onClick={() => {
                setCurrent(null);
                setAttempt(value => value + 1);
              }}>다시 시도</button>
            )}
            <Link className={styles.textLink} to={{ pathname: "/campus", search }}>식단 보기</Link>
          </div>
        )}
        {editing && (
          <CampusReviewForm dialogRef={dialog} menu={editing.menu} draft={editing} account={account}
            onSignedOut={onSignedOut} onSave={saveChanges} onClose={() => setEditing(null)} />
        )}
      </div>
    </main>
  );
}
