import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight, LuPause, LuPlay } from "react-icons/lu";
import styles from "../pages/CampusHome.module.css";

const skyLabels = { 1: "맑음", 3: "구름많음", 4: "흐림" };
const precipitationLabels = { 1: "비", 2: "진눈깨비", 3: "눈", 5: "비", 6: "진눈깨비", 7: "눈" };
// 단기예보의 PTY 4는 소나기다.
const hourLabels = { ...precipitationLabels, 4: "소나기" };
const iconBase = `${process.env.PUBLIC_URL}/meteocons`;

// 날씨 그림은 Meteocons(MIT, public/meteocons/LICENSE)를 쓴다.
// 움직임 줄이기 설정이거나 멈춤을 누르면 움직이지 않는 그림을 보인다.
function WeatherIcon({ name, look, paused, alt = "", className }) {
  return (
    <picture className={className}>
      <source media="(prefers-reduced-motion: reduce)" srcSet={`${iconBase}/${look}/static/${name}.svg`} />
      <img src={`${iconBase}/${look}/${paused ? "static" : "animated"}/${name}.svg`} alt={alt} />
    </picture>
  );
}

// 카드 색과 아이콘 스타일을 정하는 시간대: 아침 06–09, 오전 09–12, 오후 12–17, 저녁 17–20, 밤 20–06.
function timeOfDay(hour) {
  if (hour >= 6 && hour < 9) return "아침";
  if (hour >= 9 && hour < 12) return "오전";
  if (hour >= 12 && hour < 17) return "오후";
  if (hour >= 17 && hour < 20) return "저녁";
  return "밤";
}

// 시간대마다 Meteocons 시안의 아이콘 스타일을 쓰고, 낮에 흐리거나 비·눈이 오면 선 아이콘으로 바꾼다.
function iconLook(timeSlot, label) {
  if (timeSlot === "밤") return "monochrome";
  if (timeSlot === "아침" || timeSlot === "저녁") return "flat";
  return label === "맑음" || label === "구름많음" ? "fill" : "line";
}

function iconName(sky, pty, night) {
  if ([1, 4, 5].includes(pty)) return "rain";
  if ([2, 6].includes(pty)) return "sleet";
  if ([3, 7].includes(pty)) return "snow";
  if (sky === 4) return "overcast";
  if (sky === 3) return night ? "partly-cloudy-night" : "partly-cloudy-day";
  return night ? "clear-night" : "clear-day";
}

function observationTime({ baseDate, baseTime }) {
  if (typeof baseDate !== "string" || typeof baseTime !== "string") return "";
  if (!/^\d{8}$/.test(baseDate) || !/^\d{4}$/.test(baseTime)) return "";
  return ` · ${baseDate.slice(4, 6)}/${baseDate.slice(6)} ${baseTime.slice(0, 2)}:${baseTime.slice(2)} 기준`;
}

export default function CampusWeather({ menus, search, time }) {
  const [weather, setWeather] = useState(null);
  const [paused, setPaused] = useState(false);
  const [hour, minute] = time.split(":").map(Number);
  const night = hour < 6 || hour >= 18;
  const timeSlot = timeOfDay(hour);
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

  if (!weather) return null;
  const { temperature, pty, sky, high, low } = weather;
  const hourly = Array.isArray(weather.hourly) ? weather.hourly : [];
  const precipitation = precipitationLabels[pty];
  const label = pty === 0 ? skyLabels[sky] : precipitation;
  const look = iconLook(timeSlot, label);
  const tone = temperature <= 10 ? "cool" : temperature >= 25 ? "warm" : "mild";
  const warm = temperature <= 18 || Boolean(precipitation);
  const keyword = warm ? /국(?!수)|전골|찌개|온반|우동|라면|죽|짬뽕/ : /냉면|막국수|샐러드|냉모밀/;
  const recommendationWeather = precipitation ? `현재 ${precipitation}` : `현재 ${Math.round(temperature)}°`;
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
    <section className={styles.weather} data-temperature={tone} data-sky={label} data-night={night || undefined} data-time={timeSlot} data-icons={look} aria-labelledby="weather-title">
      <div className={styles.weatherTop}>
        <div className={styles.weatherReading}>
          <h2 id="weather-title">지금 한동</h2>
          {label && <span>{label}</span>}
        </div>
        {label && <WeatherIcon className={styles.weatherIcon} name={iconName(sky, pty, night)} look={look} paused={paused} />}
      </div>
      <p className={styles.weatherNow}>
        <strong>{Math.round(temperature)}°</strong>
        {Number.isFinite(high) && Number.isFinite(low) && <span>최고 {Math.round(high)}° · 최저 {Math.round(low)}°</span>}
      </p>
      <div className={styles.weatherForecast}>
        {hourly.length > 0 && (
          <ol className={styles.weatherHours} aria-label="시간대별 날씨">
            <li><span>지금</span><WeatherIcon name={iconName(sky, pty, night)} look={look} paused={paused} alt={label ?? ""} /><strong>{Math.round(temperature)}°</strong></li>
            {hourly.map(item => {
              const itemHour = Number(item.time.slice(0, 2));
              const itemNight = itemHour < 6 || itemHour >= 18;
              return (
                <li key={item.time}>
                  <span>{itemHour}시</span>
                  <WeatherIcon name={iconName(item.sky, item.pty, itemNight)} look={look} paused={paused} alt={item.pty ? hourLabels[item.pty] ?? "" : skyLabels[item.sky] ?? ""} />
                  <strong>{Math.round(item.temperature)}°</strong>
                </li>
              );
            })}
          </ol>
        )}
        {/* 날씨 그림이 계속 움직이므로 멈출 수 있는 버튼을 둔다(움직임 줄이기 설정에서는 숨김). */}
        {label && (
          <button type="button" className={styles.weatherPause} onClick={() => setPaused(value => !value)}
            aria-label={paused ? "날씨 애니메이션 다시 재생" : "날씨 애니메이션 멈추기"}>
            {paused ? <LuPlay aria-hidden="true" /> : <LuPause aria-hidden="true" />}
          </button>
        )}
      </div>
      <p className={styles.weatherSource}>기상청{observationTime(weather)}</p>
      {pick && (
        <Link className={styles.weatherPick} to={`/campus/menu/${pick.id}${search}`}>
          <span>
            <small>{warm ? "따뜻한 메뉴 추천" : "가볍게 먹기 좋은 메뉴"}</small>
            <strong>{dish}</strong>
            <small>{[pick.cafeteria, pick.meal].filter(Boolean).join(" · ")} | {recommendationWeather}</small>
          </span>
          <LuArrowUpRight aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
