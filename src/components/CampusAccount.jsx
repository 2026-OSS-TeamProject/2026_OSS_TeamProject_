import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import styles from "../pages/CampusHome.module.css";

export default function CampusAccount() {
  const { search } = useLocation();
  const loginFailed = new URLSearchParams(search).get("auth") === "failed";
  const [account, setAccount] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth", { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!controller.signal.aborted) setAccount(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  async function logout() {
    setLoggingOut(true);
    setLogoutFailed(false);
    try {
      const response = await fetch("/api/auth?action=logout", { method: "POST" });
      if (!response.ok) throw new Error("로그아웃 실패");
      setAccount({ enabled: true, user: null });
    } catch {
      setLogoutFailed(true);
    } finally {
      setLoggingOut(false);
    }
  }

  if (account?.enabled !== true && !loginFailed) {
    return <span className={styles.school}>한동대학교 학식</span>;
  }

  return (
    <div className={styles.account}>
      {account?.user && <>
        <span className={styles.accountName}>{account.user.name || "Google 계정"}</span>
        <button type="button" onClick={logout} disabled={loggingOut}>로그아웃</button>
      </>}
      {account?.enabled === true && !account.user && <a href="/api/auth?action=login">Google 로그인</a>}
      {loginFailed && !account?.user && <span role="alert">로그인에 실패했어요.</span>}
      {logoutFailed && <span role="alert">로그아웃에 실패했어요.</span>}
    </div>
  );
}
