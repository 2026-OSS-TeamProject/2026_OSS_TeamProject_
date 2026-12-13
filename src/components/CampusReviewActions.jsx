import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import CampusReviewForm from "./CampusReviewForm";
import styles from "../pages/CampusHome.module.css";

export default function CampusReviewActions({ menu, review, onChange }) {
  const { onSignedOut } = useOutletContext();
  const dialog = useRef(null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (editing) dialog.current.showModal();
  }, [editing]);

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setMessage("");
    try {
      const response = await fetch(`/api/reviews?id=${encodeURIComponent(review.id)}`, { method: "DELETE" });
      if (response.status === 401) {
        onSignedOut();
      } else if (response.status === 404) {
        setMessage("이 계정으로 관리할 수 있는 리뷰를 찾지 못했어요.");
      } else if (!response.ok) {
        throw new Error("delete");
      } else {
        onChange(null);
      }
    } catch {
      setMessage("리뷰를 삭제하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      {message && <p className={styles.reviewNotice} role="alert">{message}</p>}
      {confirming ? (
        <div className={styles.myReviewActions} role="group" aria-label={`${menu.name} 리뷰 삭제 확인`}>
          <span>이 리뷰를 삭제할까요?</span>
          <button type="button" className={styles.secondaryButton} disabled={deleting}
            onClick={() => { setMessage(""); setConfirming(false); }}>취소</button>
          <button type="button" className={styles.secondaryButton} disabled={deleting}
            onClick={remove}>{deleting ? "삭제 중…" : "삭제 확인"}</button>
        </div>
      ) : (
        <div className={styles.myReviewActions}>
          <button type="button" className={styles.secondaryButton} aria-haspopup="dialog"
            aria-label={`${menu.name} 리뷰 수정`} onClick={() => setEditing(true)}>수정</button>
          <button type="button" className={styles.secondaryButton}
            aria-label={`${menu.name} 리뷰 삭제`} onClick={() => setConfirming(true)}>삭제</button>
        </div>
      )}
      {editing && (
        <CampusReviewForm dialogRef={dialog} menu={menu} draft={review} onClose={() => setEditing(false)}
          onSave={changes => {
            setEditing(false);
            onChange({ ...review, ...changes });
          }} />
      )}
    </>
  );
}
