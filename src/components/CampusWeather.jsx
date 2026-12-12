import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight } from "react-icons/lu";
import styles from "../pages/CampusHome.module.css";

const skyLabels = { 1: "맑음", 3: "구름많음", 4: "흐림" };
const precipitationLabels = { 1: "비", 2: "진눈깨비", 3: "눈", 5: "비", 6: "진눈깨비", 7: "눈" };

function observationTime({ baseDate, baseTime }) {
  if (typeof baseDate !== "string" || typeof baseTime !== "string") return "";
  if (!/^\d{8}$/.test(baseDate) || !/^\d{4}$/.test(baseTime)) return "";
  return ` · ${baseDate.slice(4, 6)}/${baseDate.slice(6)} ${baseTime.slice(0, 2)}:${baseTime.slice(2)} 기준`;
}

export default function CampusWeather({ menus, search, time }) {
  const [weather, setWeather] = useState(null);
  const scene = useRef(null);
  const [inView, setInView] = useState(false);
  const [hour, minute] = time.split(":").map(Number);
  const night = hour < 6 || hour >= 18;
  // 홈의 한국 시각을 사용해 실황과 예보가 모두 갱신되는 매시 45분에 다시 조회한다.
  const updateHour = minute < 45 ? (hour + 23) % 24 : hour;

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/weather", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("날씨 조회 실패");
        return response.json();
      })
      .then(current => {
        if (controller.signal.aborted) return;
        setWeather(Number.isFinite(current?.temperature) ? current : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setWeather(null);
      });
    return () => controller.abort();
  }, [updateHour]);

  useEffect(() => {
    if (!scene.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(scene.current);
    return () => observer.disconnect();
  }, [weather]);

  if (!weather) return null;
  const { temperature, pty, sky } = weather;
  const precipitation = precipitationLabels[pty];
  const label = pty === 0 ? skyLabels[sky] : precipitation;
  const tone = temperature <= 10 ? "cool" : temperature >= 25 ? "warm" : "mild";
  const warm = temperature <= 18 || Boolean(precipitation);
  const keyword = warm ? /국(?!수)|전골|찌개|온반|우동|라면|죽|짬뽕/ : /냉면|막국수|샐러드|냉모밀/;
  const reason = precipitation ? "강수가 관측됐어요." : warm ? "기온이 18°C 이하예요." : "기온이 18°C를 넘어요.";
  let pick;
  let dish;
  for (const menu of menus) {
    dish = [menu.name, ...(menu.components ?? [])].find(name => keyword.test(name));
    if (dish) {
      pick = menu;
      break;
    }
  }

  return (
    <section className={styles.weather} data-temperature={tone} data-sky={label} data-night={night || undefined} aria-labelledby="weather-title">
      <div className={styles.weatherTop}>
        <div className={styles.weatherReading}>
          <h2 id="weather-title">지금 한동</h2>
          <strong>{Math.round(temperature)}°</strong>
          {label && <span>{label}</span>}
        </div>
        <div className={styles.weatherScene} ref={scene} data-moving={inView || undefined} aria-hidden="true" hidden={!label}>
          <span className={styles.sun} />
          <span className={styles.cloud} />
          <span className={styles.precipitation} />
          <span className={styles.hills} />
        </div>
      </div>
      <p className={styles.weatherSource}>기상청{observationTime(weather)}</p>
      {pick && (
        <Link className={styles.weatherPick} to={`/campus/menu/${pick.id}${search}`}>
          <span>
            <small>{warm ? "따뜻한 메뉴 추천" : "가볍게 먹기 좋은 메뉴"}</small>
            <strong>{dish === pick.name ? dish : `${dish} · ${pick.name}`}</strong>
            <small>{reason}</small>
            <span>{pick.cafeteria}</span>
          </span>
          <LuArrowUpRight aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
