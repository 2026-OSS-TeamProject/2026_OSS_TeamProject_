import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight } from "react-icons/lu";
import styles from "../pages/CampusHome.module.css";

const forecast = "https://api.open-meteo.com/v1/forecast?latitude=36.103&longitude=129.388&current=temperature_2m,weather_code,is_day&timezone=Asia%2FSeoul";

function weatherLabel(code) {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "눈";
  if (code >= 95) return "뇌우";
  if (code >= 51) return "비";
  if (code >= 45) return "안개";
  if (code >= 2) return "구름";
  return "맑음";
}

export default function CampusWeather({ menus, search }) {
  const [weather, setWeather] = useState(null);
  const scene = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetch(forecast, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("날씨 조회 실패");
        return response.json();
      })
      .then(({ current }) => {
        if (!controller.signal.aborted && Number.isFinite(current?.temperature_2m) && Number.isFinite(current?.weather_code)) {
          setWeather(current);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!scene.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(scene.current);
    return () => observer.disconnect();
  }, [weather]);

  if (!weather) return null;
  const label = weatherLabel(weather.weather_code);
  const temperature = weather.temperature_2m;
  const tone = temperature <= 10 ? "cool" : temperature >= 25 ? "warm" : "mild";
  const warm = weather.temperature_2m <= 18 || weather.weather_code >= 51;
  const pick = menus.find(({ name, components = [] }) =>
    (warm ? /국(?!수)|전골|찌개|온반|우동|라면|죽|짬뽕/ : /냉면|막국수|샐러드|냉모밀/).test([name, ...components].join(" "))
  );

  return (
    <section className={styles.weather} data-temperature={tone} data-sky={label} data-night={weather.is_day === 0 || undefined} aria-labelledby="weather-title">
      <div className={styles.weatherTop}>
        <div className={styles.weatherReading}>
          <h2 id="weather-title">지금 한동</h2>
          <strong>{Math.round(temperature)}°</strong>
          <span>{label}</span>
        </div>
        <div className={styles.weatherScene} ref={scene} data-moving={inView || undefined} aria-hidden="true">
          <span className={styles.sun} />
          <span className={styles.cloud} />
          <span className={styles.precipitation} />
          <span className={styles.hills} />
        </div>
      </div>
      {pick && (
        <Link className={styles.weatherPick} to={`/campus/menu/${pick.id}${search}`}>
          <span><small>{warm ? "따뜻한 메뉴 추천" : "가볍게 먹기 좋은 메뉴"}</small><strong>{pick.name}</strong><span>{pick.cafeteria}</span></span>
          <LuArrowUpRight aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
