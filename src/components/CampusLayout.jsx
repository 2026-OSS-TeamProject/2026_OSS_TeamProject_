import { useEffect } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { LuUtensils } from "react-icons/lu";
import styles from "../pages/CampusHome.module.css";

export default function CampusLayout() {
  const { pathname, search } = useLocation();
  const layout = process.env.NODE_ENV !== "production" ? new URLSearchParams(search).get("layout") : null;
  const reference = layout !== "classic" && layout !== "compact";
  const layoutSearch = reference ? "" : `?layout=${layout}`;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className={reference ? `${styles.site} ${styles.reference}` : styles.site} lang="ko">
      <header className={styles.topbar}>
        {reference && (
          <div className={styles.utility}>
            <div className={styles.container}>
              <a href="https://www.handong.edu/">한동대학교</a>
              <a href="https://smart.handong.edu/">스마트캠퍼스</a>
            </div>
          </div>
        )}
        <div className={styles.container}>
          <Link className={styles.brand} to={`/campus${layoutSearch}`} aria-label="한동한끼 식단">
            <span><LuUtensils aria-hidden="true" /></span>
            한동한끼
          </Link>
          <nav className={styles.nav} aria-label="주 메뉴">
            <NavLink to={`/campus${layoutSearch}`} end className={pathname.startsWith("/campus/menu/") ? styles.sectionActive : undefined}>홈</NavLink>
            <NavLink to={`/campus/ranking${layoutSearch}`}>랭킹</NavLink>
            <NavLink to={`/campus/reviews${layoutSearch}`}>나의 리뷰</NavLink>
          </nav>
          <span className={styles.school}>한동대학교 학식</span>
        </div>
      </header>
      <Outlet context={layout} />
      <footer className={styles.footer}>
        <div className={styles.container}>
          <strong>한동한끼</strong>
          <a href="https://smart.handong.edu/">식단 출처 · 한동대학교 스마트캠퍼스</a>
        </div>
      </footer>
    </div>
  );
}
