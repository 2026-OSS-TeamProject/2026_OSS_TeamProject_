import { useEffect, useState } from "react";
import styles from "../pages/CampusHome.module.css";

export default function CampusReviewPhoto({ photo, photoId }) {
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview({ photo, url });
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const src = photoId ? `/api/reviews?photo=${encodeURIComponent(photoId)}` : preview?.photo === photo && preview?.url;
  return src ? <img className={styles.reviewPhoto} src={src} alt="리뷰 첨부 사진" loading="lazy" /> : null;
}
