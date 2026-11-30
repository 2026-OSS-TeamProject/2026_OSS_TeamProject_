import React, { useState } from "react";
import styles from "../pages/CampusHome.module.css";

export default function CampusReviewForm({ dialogRef, menu, draft, onSave }) {
  const [message, setMessage] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    if (!onSave) {
      setMessage("리뷰 저장 기능을 준비 중이에요.");
      return;
    }
    const fields = new FormData(event.currentTarget);
    const rating = Number(fields.get("rating"));
    const text = String(fields.get("review") ?? "").trim();
    if (!text || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      setMessage("별점과 리뷰 내용을 확인해 주세요.");
      return;
    }
    onSave({ rating, text });
    dialogRef.current.close();
  }

  return (
    <dialog
      className={styles.reviewDialog}
      ref={dialogRef}
      aria-labelledby="review-title"
      onClose={() => setMessage("")}
    >
      <h2 id="review-title">{draft ? "리뷰 수정" : "리뷰 작성"}</h2>
      <form className={styles.reviewForm} onInput={() => setMessage("")} onSubmit={handleSubmit}>
        <label>
          식당
          <input name="cafeteria" type="text" value={menu.cafeteria} readOnly />
        </label>
        <label>
          메뉴 이름
          <input name="menu" type="text" value={menu.name} readOnly />
        </label>
        <label>
          별점
          <select name="rating" defaultValue="" required>
            <option value="" disabled>별점을 선택해 주세요</option>
            {[1, 2, 3, 4, 5].map((score) => (
              <option key={score} value={score}>{score}점</option>
            ))}
          </select>
        </label>
        <label>
          리뷰
          <textarea name="review" rows={4} maxLength={500} placeholder="소감을 남겨 주세요" required />
        </label>
        {onSave && <p className={styles.reviewNotice}>미리보기 리뷰는 새로고침하면 사라져요.</p>}
        {message && <p className={styles.reviewNotice} role="status">{message}</p>}
        <div className={styles.reviewButtons}>
          <button type="button" onClick={() => dialogRef.current.close()}>취소</button>
          <button type="submit" className={styles.writeReview}>{draft ? "변경 저장" : "리뷰 등록"}</button>
        </div>
      </form>
    </dialog>
  );
}
