import React, { useRef, useState } from "react";
import styles from "../pages/CampusHome.module.css";

export default function CampusReviewForm({ dialogRef, menu, draft, preview, onSave }) {
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(null);

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const rating = Number(fields.get("rating"));
    const text = String(fields.get("review") ?? "").trim();
    if (!text || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      setMessage("별점과 리뷰 내용을 확인해 주세요.");
      return;
    }
    if (preview) {
      onSave({ rating, text });
      dialogRef.current.close();
      return;
    }
    setSaving(true);
    try {
      if (pending.current?.text !== text || pending.current?.rating !== rating) {
        pending.current = { requestId: crypto.randomUUID(), rating, text };
      }
      const response = await fetch("/api/reviews", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...pending.current, date: menu.id.slice(0, 10), menuId: menu.id, menuKey: menu.menuKey }),
      });
      const result = await response.json();
      if (!response.ok || !result.saved) throw new Error(result.error || "리뷰를 저장하지 못했어요.");
      pending.current = null;
      onSave({ rating, text });
      dialogRef.current?.close();
    } catch (error) {
      setMessage(error.message?.includes("요.") ? error.message : "리뷰를 저장하지 못했어요. 다시 시도해 주세요.");
    } finally { setSaving(false); }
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
        {preview && <p className={styles.reviewNotice}>미리보기 리뷰는 새로고침하면 사라져요.</p>}
        {message && <p className={styles.reviewNotice} role="status">{message}</p>}
        <div className={styles.reviewButtons}>
          <button type="button" onClick={() => dialogRef.current.close()}>취소</button>
          <button type="submit" disabled={saving} className={styles.writeReview}>{saving ? "저장 중…" : draft ? "변경 저장" : "리뷰 등록"}</button>
        </div>
      </form>
    </dialog>
  );
}
