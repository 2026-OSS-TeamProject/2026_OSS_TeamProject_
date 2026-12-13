import React, { useEffect, useId, useRef, useState } from "react";
import { LuStar } from "react-icons/lu";
import { useOutletContext } from "react-router-dom";
import CampusReviewPhoto from "./CampusReviewPhoto";
import styles from "../pages/CampusHome.module.css";

const photoTypes = ["image/jpeg", "image/png", "image/webp"];
const photoLimit = 3;

function encodePhoto(photo) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",", 2)[1]);
    reader.onerror = () => reject(new Error("사진을 읽지 못했어요. 다시 선택해 주세요."));
    reader.readAsDataURL(photo);
  });
}

export default function CampusReviewForm({ dialogRef, menu, draft, preview, onSave, onClose }) {
  const { onSignedOut } = useOutletContext();
  const titleId = useId();
  const photoHelpId = useId();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(null);
  const activeRequest = useRef(null);
  const editing = !preview && Boolean(draft?.id);
  const [selectedRating, setSelectedRating] = useState(null);
  const currentRating = selectedRating ?? draft?.rating ?? 0;
  const [photoChange, setPhotoChange] = useState(undefined);
  const photo = photoChange === undefined ? draft?.photo : photoChange;
  const photoId = photoChange === undefined ? draft?.photoId : undefined;

  useEffect(() => () => activeRequest.current?.abort(), []);

  function selectPhoto(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (!photoTypes.includes(file.type) || file.size === 0 || file.size > photoLimit * 1024 * 1024) {
      event.target.value = "";
      setMessage(`${photoLimit}MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.`);
      return;
    }
    setMessage("");
    setPhotoChange(file);
  }

  function reset() {
    setMessage("");
    setSelectedRating(null);
    setPhotoChange(undefined);
    onClose?.();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving || activeRequest.current) return;
    const fields = new FormData(event.currentTarget);
    const rating = Number(fields.get("rating"));
    const text = String(fields.get("review") ?? "").trim();
    if (!text || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      setMessage("별점과 리뷰 내용을 확인해 주세요.");
      return;
    }
    if (preview) {
      onSave({ rating, text, photo });
      dialogRef.current.close();
      return;
    }
    setSaving(true);
    const controller = new AbortController();
    activeRequest.current = controller;
    try {
      const body = { rating, text };
      if (photoChange) body.photoBase64 = await encodePhoto(photoChange);
      else if (editing && photoChange === null) body.photoBase64 = null;
      if (!editing) {
        if (pending.current?.text !== text || pending.current?.rating !== rating || pending.current?.photo !== photo) {
          pending.current = { requestId: crypto.randomUUID(), rating, text, photo };
        }
        Object.assign(body, {
          requestId: pending.current.requestId, date: menu.id.slice(0, 10), menuId: menu.id, menuKey: menu.menuKey,
        });
      }
      const response = await fetch(editing ? `/api/reviews?id=${encodeURIComponent(draft.id)}` : "/api/reviews", {
        method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.status === 401) {
        onSignedOut();
        return;
      }
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !result.saved) throw new Error(result.error || "리뷰를 저장하지 못했어요.");
      pending.current = null;
      onSave({ id: editing ? draft.id : body.requestId, rating, text, photo, photoId, mine: true });
      dialogRef.current?.close();
    } catch (error) {
      setMessage(error.message?.includes("요.") ? error.message : "리뷰를 저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      activeRequest.current = null;
      setSaving(false);
    }
  }

  return (
    <dialog
      className={styles.reviewDialog}
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={reset}
      onCancel={(event) => { if (saving) event.preventDefault(); }}
    >
      <h2 id={titleId}>{draft ? "리뷰 수정" : "리뷰 작성"}</h2>
      <form className={styles.reviewForm} onInput={() => setMessage("")} onSubmit={handleSubmit}>
        <label>
          식당
          <input name="cafeteria" type="text" value={menu.cafeteria} readOnly />
        </label>
        <label>
          메뉴 이름
          <input name="menu" type="text" value={menu.name} readOnly />
        </label>
        <fieldset className={styles.starRating} disabled={saving}>
          <legend>별점</legend>
          <div className={styles.stars}>
            {[1, 2, 3, 4, 5].map(score => (
              <label key={score}>
                <input type="radio" name="rating" value={score} aria-label={`${score}점`}
                  required checked={currentRating === score} onChange={() => setSelectedRating(score)} />
                <LuStar aria-hidden="true" className={score <= currentRating ? styles.filledStar : undefined} />
              </label>
            ))}
          </div>
          <span aria-hidden="true">{currentRating ? `${currentRating}점` : ""}</span>
        </fieldset>
        <label>
          리뷰
          <textarea name="review" rows={4} defaultValue={draft?.text ?? ""} maxLength={500} placeholder="소감을 남겨 주세요" required readOnly={saving} />
        </label>
        <label>
          사진 첨부 (선택)
          <input name="photo" type="file" accept={photoTypes.join(",")} onChange={selectPhoto} disabled={saving} aria-describedby={photoHelpId} />
        </label>
        <p id={photoHelpId} className={styles.reviewNotice}>
          JPG·PNG·WebP 1장, 최대 {photoLimit}MB.{preview ? " 미리보기 리뷰와 사진은 새로고침하면 사라져요." : " 첨부 사진은 리뷰와 함께 공개돼요."}
        </p>
        {!preview && !editing && (
          <p className={styles.reviewNotice}>작성한 학교 계정으로 로그인하면 다른 기기에서도 수정·삭제할 수 있어요.</p>
        )}
        {(photo || photoId) && (
          <div>
            <CampusReviewPhoto photo={photo} photoId={photoId} />
            <button type="button" className={styles.secondaryButton} disabled={saving} onClick={(event) => {
              event.currentTarget.form.elements.photo.value = "";
              setPhotoChange(null);
            }}>사진 제거</button>
          </div>
        )}
        {message && <p className={styles.reviewNotice} role="status">{message}</p>}
        <div className={styles.reviewButtons}>
          <button type="button" disabled={saving} onClick={() => dialogRef.current.close()}>취소</button>
          <button type="submit" disabled={saving} className={styles.writeReview}>{saving ? "저장 중…" : draft ? "변경 저장" : "리뷰 등록"}</button>
        </div>
      </form>
    </dialog>
  );
}
