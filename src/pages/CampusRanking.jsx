import { Link } from "react-router-dom";
import styles from "./CampusHome.module.css";

export default function CampusRanking() {
  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <h1>리뷰 랭킹</h1>
        <div className={styles.rankingEmpty}>
          <p>아직 등록된 리뷰가 없어요.</p>
          <Link className={styles.secondaryButton} to="/campus">식단 보기</Link>
        </div>
      </div>
    </main>
  );
}
