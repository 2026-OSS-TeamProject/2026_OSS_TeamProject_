import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LuArrowUpRight, LuPause, LuPlay } from "react-icons/lu";
import { rankByRating } from "../data/useCampusRanking";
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
  if (!/^\d{8}$/.test(baseDate) || !/^(?:[01]\d|2[0-3])[0-5]\d$/.test(baseTime)) return "";
  return ` · ${baseDate.slice(4, 6)}/${baseDate.slice(6)} ${baseTime.slice(0, 2)}:${baseTime.slice(2)} 기준`;
}

// 매시 45분에 갱신한다. 이전 자료만 있거나 실패한 경우에는 5분 안에 다시 조회한다.
function requestMinute(now, last) {
  if (!last) return now;
  const day = 24 * 60;
  const elapsed = (now - last.minute + day) % day;
  const until45 = 45 - last.minute % 60;
  const regular = until45 > 0 ? until45 : until45 + 60;
  const interval = !last.weather || last.weather.stale ? Math.min(5, regular) : regular;
  return elapsed >= interval ? now : last.minute;
}

// 비·눈은 기온보다 먼저 적용한다. 같은 날씨에 해당하는 음식끼리는 우선순위가 없다.
function matchesWeather(name, temperature, precipitation) {
  const dish = name.replace(/\s/g, "");
  const soup = /국밥|국(?:$|[(&+/,])|찌개|온반|죽/.test(dish);
  if (precipitation === "비") return soup || /칼국수|짬뽕|전(?:$|[(&+/,])|수제비|라면|우동/.test(dish);
  if (precipitation) return soup || /전골|우동|칼국수|짬뽕|(?:곰|갈비|설렁|삼계|어묵|매운|감자)탕/.test(dish);
  if (temperature <= 10) return soup || /전골|곰탕|우동|라면|짬뽕/.test(dish);
  if (temperature <= 18) {
    const warmNoodles = dish.includes("국수") && !/(막|콩|비빔|냉)국수/.test(dish);
    return soup || warmNoodles || /우동|덮밥|돈까스|돈가스/.test(dish);
  }
  if (temperature < 25) return /비빔밥|덮밥|돈까스|돈가스|제육|파스타|샐러드|김밥/.test(dish);
  return /냉면|냉모밀|막국수|콩국수|비빔면|샐러드|쫄면/.test(dish);
}

function weatherPick(menus, temperature, precipitation, ranking, reviewsByMenu) {
  const candidates = [];
  for (const menu of menus) {
    const dish = [menu.name, ...(menu.components ?? [])].find(name => matchesWeather(name, temperature, precipitation));
    if (dish) candidates.push({ ...menu, menuKey: menu.menuKey || menu.id, dish });
  }

  // 같은 끼니의 상위 5개 중 날씨에 맞는 첫 메뉴를 고른다. 식판 구성품은 식판의 평점을 따른다.
  for (const row of ranking) {
    const pick = candidates.find(menu => row.menuKey ? menu.menuKey === row.menuKey : menu.id === row.id);
    if (pick) return pick;
  }

  // 아침이거나 순위에 후보가 없으면 누적 리뷰로 비교한다. 모두 미평가일 때만 식단 순서를 쓴다.
  const rated = candidates.map(menu => {
    const reviews = reviewsByMenu?.get(menu.id) ?? [];
    return { ...menu, total: reviews.reduce((sum, review) => sum + review.rating, 0), count: reviews.length };
  });
  return rankByRating(rated)[0] ?? candidates[0];
}

export default function CampusWeather({ menus, search, time, ranking = [], reviewsByMenu }) {
  const [last, setLast] = useState(null);
  const [paused, setPaused] = useState(false);
  const [hour, minute] = time.split(":").map(Number);
  const checkedAt = requestMinute(hour * 60 + minute, last);

  useEffect(() => {
    const controller = new AbortController();
    // 응답이 늦어져도 다음 시계 갱신 때 같은 요청을 취소하고 다시 보내지 않는다.
    setLast(previous => ({ minute: checkedAt, weather: previous?.weather }));
    fetch("/api/weather", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("날씨 조회 실패");
        return response.json();
      })
      .then(current => {
        if (controller.signal.aborted) return;
        setLast({ minute: checkedAt, weather: Number.isFinite(current?.temperature) ? current : null });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLast({ minute: checkedAt, weather: null });
      });
    return () => controller.abort();
  }, [checkedAt]);

  const weather = last?.weather;
  if (!weather) return null;
  const { temperature, pty, sky, high, low, stale } = weather;
  const observed = observationTime(weather);
  if (stale && !observed) return null;
  const displayHour = stale ? Number(weather.baseTime.slice(0, 2)) : hour;
  const night = displayHour < 6 || displayHour >= 18;
  const timeSlot = timeOfDay(displayHour);
  const hourly = !stale && Array.isArray(weather.hourly) ? weather.hourly : [];
  const precipitation = precipitationLabels[pty];
  const label = pty === 0 ? skyLabels[sky] : precipitation;
  const look = iconLook(timeSlot, label);
  const tone = temperature <= 10 ? "cool" : temperature >= 25 ? "warm" : "mild";
  const recommendationTitle = temperature <= 18 || precipitation ? "따뜻한 메뉴 추천"
    : temperature >= 25 ? "가볍게 먹기 좋은 메뉴" : "오늘 날씨에 어울리는 메뉴";
  const pick = !stale && weatherPick(menus, temperature, precipitation, ranking, reviewsByMenu);
  const recommendationWeather = precipitation ? `현재 ${precipitation}` : `현재 ${Math.round(temperature)}°`;

  return (
    <section className={styles.weather} data-temperature={tone} data-sky={label} data-night={night || undefined} data-time={timeSlot} data-icons={look} aria-labelledby="weather-title">
      <div className={styles.weatherTop}>
        <div className={styles.weatherReading}>
          <h2 id="weather-title">{stale ? "한동 이전 날씨" : "지금 한동"}</h2>
          {label && <span>{label}</span>}
        </div>
        {label && <WeatherIcon className={styles.weatherIcon} name={iconName(sky, pty, night)} look={look} paused={stale || paused} />}
      </div>
      <p className={styles.weatherNow}>
        <strong>{Math.round(temperature)}°</strong>
        {!stale && Number.isFinite(high) && Number.isFinite(low) && <span>최고 {Math.round(high)}° · 최저 {Math.round(low)}°</span>}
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
        {!stale && label && (
          <button type="button" className={styles.weatherPause} onClick={() => setPaused(value => !value)}
            aria-label={paused ? "날씨 애니메이션 다시 재생" : "날씨 애니메이션 멈추기"}>
            {paused ? <LuPlay aria-hidden="true" /> : <LuPause aria-hidden="true" />}
          </button>
        )}
      </div>
      <p className={styles.weatherSource} aria-live="polite">{stale ? "기상청 이전 관측값" : "기상청"}{observed}</p>
      {pick && (
        <Link className={styles.weatherPick} to={`/campus/menu/${pick.id}${search}`}>
          <span>
            <small>{recommendationTitle}</small>
            <strong>{pick.dish}</strong>
            <small>{[pick.cafeteria, pick.meal].filter(Boolean).join(" · ")} | {recommendationWeather}</small>
          </span>
          <LuArrowUpRight aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
