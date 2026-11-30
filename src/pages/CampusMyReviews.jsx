import { Link, useLocation } from "react-router-dom";
import styles from "./CampusHome.module.css";

export default function CampusMyReviews() {
  const { search } = useLocation();

  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <h1>나의 리뷰</h1>
        <div className={styles.rankingEmpty}>
          <p>아직 작성한 리뷰가 없어요.</p>
          <Link className={styles.secondaryButton} to={{ pathname: "/campus", search }}>식단 보기</Link>
        </div>
      </div>
    </main>
  );
}
