import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight, LuCloud, LuCloudRain, LuSnowflake, LuSun } from "react-icons/lu";
import styles from "../pages/CampusHome.module.css";

const forecast = "https://api.open-meteo.com/v1/forecast?latitude=36.103&longitude=129.388&current=temperature_2m,weather_code&timezone=Asia%2FSeoul";

function weatherLabel(code) {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: "눈", Icon: LuSnowflake };
  if (code >= 51) return { label: "비", Icon: LuCloudRain };
  if (code >= 2) return { label: code >= 45 ? "안개" : "구름", Icon: LuCloud };
  return { label: "맑음", Icon: LuSun };
}

export default function CampusWeather({ menus, search }) {
  const [weather, setWeather] = useState(null);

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

  if (!weather) return null;
  const { label, Icon } = weatherLabel(weather.weather_code);
  const warm = weather.temperature_2m <= 18 || weather.weather_code >= 51;
  const pick = menus.find(({ name }) =>
    (warm ? /국(?!수)|전골|찌개|온반|우동|라면|죽|짬뽕/ : /냉면|막국수|샐러드|냉모밀/).test(name)
  );

  return (
    <section className={styles.weather} aria-labelledby="weather-title">
      <div className={styles.weatherTop}>
        <Icon aria-hidden="true" />
        <h2 id="weather-title">지금 한동</h2>
        <strong>{Math.round(weather.temperature_2m)}°</strong>
      </div>
      <p className={styles.weatherCondition}>{label}</p>
      {pick && (
        <Link className={styles.weatherPick} to={`/campus/menu/${pick.id}${search}`}>
          <span><small>{warm ? "따뜻한 메뉴 추천" : "가볍게 먹기 좋은 메뉴"}</small><strong>{pick.name}</strong><span>{pick.cafeteria}</span></span>
          <LuArrowUpRight aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
