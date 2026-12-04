import { useEffect, useState } from "react";
import styles from "../pages/CampusHome.module.css";

export default function CampusReviewPhoto({ photo }) {
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview({ photo, url });
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  return photo && preview?.photo === photo
    ? <img className={styles.reviewPhoto} src={preview.url} alt="리뷰 첨부 사진" />
    : null;
}
