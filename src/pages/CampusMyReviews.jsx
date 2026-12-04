import { useState } from "react";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import CampusReviewPhoto from "../components/CampusReviewPhoto";
import styles from "./CampusHome.module.css";

export default function CampusMyReviews() {
  const { search } = useLocation();
  const { draftReviews, deleteDraft, reviewPreview } = useOutletContext();
  const reviews = reviewPreview ? Object.values(draftReviews).reverse() : [];
  const [confirming, setConfirming] = useState(null);
  const [notice, setNotice] = useState("");

  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <h1>나의 리뷰</h1>
        {reviewPreview && <p className={styles.description}>미리보기 리뷰는 새로고침하면 사라져요.</p>}
        {notice && <p className={styles.description} role="status">{notice}</p>}
        {reviews.length > 0 ? (
          <ul className={`${styles.reviewList} ${styles.myReviewList}`} aria-label="내가 작성한 리뷰">
            {reviews.map(({ menu, rating, text, photo }) => {
              const detail = { pathname: `/campus/menu/${menu.id}`, search };
              const date = menu.id.slice(0, 10);
              return (
                <li key={menu.id}>
                  <div className={styles.myReviewHeading}>
                    <h2><Link className={styles.textLink} to={detail}>{menu.name}</Link></h2>
                    <span className={styles.menuRating}>★ {rating.toFixed(1)}</span>
                  </div>
                  <p className={styles.eyebrow}>{menu.cafeteria} · <time dateTime={date}>{date}</time></p>
                  <p>{text}</p>
                  {photo && <CampusReviewPhoto photo={photo} />}
                  {confirming === menu.id ? (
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
            <p>{reviewPreview ? "아직 작성한 리뷰가 없어요." : "작성한 리뷰는 해당 메뉴의 상세 화면에서 볼 수 있어요."}</p>
            <Link className={styles.secondaryButton} to={{ pathname: "/campus", search }}>식단 보기</Link>
          </div>
        )}
      </div>
    </main>
  );
}
