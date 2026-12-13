import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import styles from "../pages/CampusHome.module.css";

export function useCampusAccount() {
  const [account, setAccount] = useState();
  const pending = useRef(null);
  const onSignedOut = useCallback(() => {
    pending.current?.abort();
    setAccount({ enabled: true, user: null });
  }, []);

  useEffect(() => {
    function refresh() {
      pending.current?.abort();
      pending.current = new AbortController();
      const { signal } = pending.current;
      fetch("/api/auth", { signal })
        .then((response) => response.ok ? response.json() : null)
        .then((data) => { if (!signal.aborted) setAccount(data); })
        .catch(() => { if (!signal.aborted) setAccount(null); });
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      pending.current?.abort();
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return { account, onSignedOut };
}

export function ReviewLogin({ account, children }) {
  if (account === undefined) return <span role="status">로그인 확인 중…</span>;
  if (!account?.enabled) return <span role="status">지금은 학교 로그인을 이용할 수 없어요.</span>;
  return <a className={styles.secondaryButton} href="/api/auth?action=login">{children}</a>;
}

export default function CampusAccount({ account, onSignedOut }) {
  const { search } = useLocation();
  const authStatus = new URLSearchParams(search).get("auth");
  const schoolRequired = authStatus === "school-required";
  const loginFailed = schoolRequired || authStatus === "failed";
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);

  async function logout() {
    setLoggingOut(true);
    setLogoutFailed(false);
    try {
      const response = await fetch("/api/auth?action=logout", { method: "POST" });
      if (!response.ok) throw new Error("로그아웃 실패");
      onSignedOut();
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
        <span>학교 계정 인증 완료</span>
        <button type="button" onClick={logout} disabled={loggingOut}>로그아웃</button>
      </>}
      {account?.enabled === true && !account.user && <a href="/api/auth?action=login">학교 계정 로그인</a>}
      {loginFailed && !account?.user && (
        <span role="alert">{schoolRequired ? "@handong.ac.kr 또는 @handong.edu 학교 계정으로 로그인해 주세요." : "로그인에 실패했어요."}</span>
      )}
      {logoutFailed && <span role="alert">로그아웃에 실패했어요.</span>}
    </div>
  );
}
