import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { LuUtensils } from "react-icons/lu";
import CampusAccount, { useCampusAccount } from "./CampusAccount";
import { isSampleReviewPreview } from "../data/useCampusReviews";
import styles from "../pages/CampusHome.module.css";

export default function CampusLayout() {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const layout = process.env.NODE_ENV !== "production" ? params.get("layout") : null;
  const reference = layout !== "classic" && layout !== "compact";
  const reviewPreview = isSampleReviewPreview(params);
  const previewParams = new URLSearchParams();
  if (!reference) previewParams.set("layout", layout);
  if (reviewPreview) previewParams.set("ratings", "sample");
  const previewQuery = previewParams.toString();
  const previewSearch = previewQuery ? `?${previewQuery}` : "";
  const [draftReviews, setDraftReviews] = useState({});
  const { account, onSignedOut } = useCampusAccount();

  function saveDraft(menu, review) {
    setDraftReviews((current) => ({ ...current, [menu.id]: { ...review, menu, mine: true, createdAt: current[menu.id]?.createdAt || new Date(Date.now()).toISOString() } }));
  }

  function deleteDraft(menuId) {
    setDraftReviews((current) => {
      const next = { ...current };
      delete next[menuId];
      return next;
    });
  }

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
          <Link className={styles.brand} to={`/campus${previewSearch}`} aria-label="한동한끼 식단">
            <span><LuUtensils aria-hidden="true" /></span>
            한동한끼
          </Link>
          <nav className={styles.nav} aria-label="주 메뉴">
            <NavLink to={`/campus${previewSearch}`} end className={pathname.startsWith("/campus/menu/") ? styles.sectionActive : undefined}>홈</NavLink>
            <NavLink to={`/campus/ranking${previewSearch}`}>랭킹</NavLink>
            <NavLink to={`/campus/reviews${previewSearch}`}>나의 리뷰</NavLink>
          </nav>
          <CampusAccount account={account} onSignedOut={onSignedOut} />
        </div>
      </header>
      <Outlet context={{ layout, draftReviews, saveDraft, deleteDraft, reviewPreview, account, onSignedOut }} />
      <footer className={styles.footer}>
        <div className={styles.container}>
          <strong>한동한끼</strong>
          <a href="https://smart.handong.edu/">식단 출처 · 한동대학교 스마트캠퍼스</a>
        </div>
      </footer>
    </div>
  );
}
