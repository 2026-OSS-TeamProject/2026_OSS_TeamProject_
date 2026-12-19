import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CampusWeather from "./CampusWeather";

const originalFetch = global.fetch;
const menus = [
  { id: "cold", name: "냉면", cafeteria: "맘스키친" },
  { id: "warm", name: "점심 식단", components: ["미역국", "쌀밥"], cafeteria: "든든한동", meal: "점심" },
];

function card(time = "12:00", meals = menus, options = {}) {
  return (
    <MemoryRouter>
      <CampusWeather menus={meals} search="?date=2026-12-08" time={time} {...options} />
    </MemoryRouter>
  );
}

afterEach(() => {
  global.fetch = originalFetch;
});

test.each([
  [1, "비"], [5, "비"], [2, "진눈깨비"], [6, "진눈깨비"], [3, "눈"], [7, "눈"],
])("prefers observed PTY %i over the sky forecast even on a warm day", async (pty, label) => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ temperature: 25, pty, sky: 1 }) }));
  render(card());
  expect(await screen.findByText(label)).toBeVisible();
  const recommendation = screen.getByRole("link", { name: /따뜻한 메뉴 추천/ });
  expect(recommendation).toHaveAttribute("href", "/campus/menu/warm?date=2026-12-08");
  expect(within(recommendation).getByText("미역국", { selector: "strong" })).toBeVisible();
  expect(recommendation).toHaveTextContent(`든든한동 · 점심 | 현재 ${label}`);
  expect(screen.getByRole("region")).toHaveAttribute("data-sky", label);
});

test.each([
  [10, 0, "돼지국밥", "돈까스"],
  [10.1, 0, "잔치국수", "막국수"],
  [18, 0, "우동", "비빔밥"],
  [18.1, 0, "비빔밥", "라면"],
  [24.9, 0, "제육볶음", "냉면"],
  [25, 0, "냉모밀", "제육볶음"],
  [27, 1, "해물파전", "냉면"],
  [27, 2, "만두전골", "탕수육"],
  [27, 3, "갈비탕", "감자맛탕"],
])("at %s°C with PTY %s only considers %s, even if %s ranks first", async (temperature, pty, match, excluded) => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ temperature, pty }) }));
  const meals = [{ id: "excluded", name: excluded }, { id: "match", name: match }];
  const { rerender } = render(card("12:00", meals, { ranking: meals }));
  expect(await screen.findByRole("link")).toHaveTextContent(match);
  rerender(card("12:00", [meals[0]], { ranking: meals }));
  expect(screen.queryByRole("link")).toBeNull();
});

test("uses the first weather match in the meal ranking, then the ranking formula on accumulated reviews", async () => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ temperature: 9, pty: 0 }) }));
  const meals = [...menus, { id: "rice", name: "돼지국밥" }, { id: "noodle", name: "홍 짬뽕", menuKey: "spicy" }];
  const reviewsByMenu = new Map([
    ["warm", [5]], ["rice", [5, 5]], ["noodle", [5, 4, 5]],
  ].map(([id, stars]) => [id, stars.map(rating => ({ rating }))]));
  const draw = (ranking, reviews = reviewsByMenu) => card("12:00", meals, { ranking, reviewsByMenu: reviews });
  const { rerender } = render(draw([menus[0], meals[2], meals[3]]));
  expect(await screen.findByRole("link")).toHaveTextContent("돼지국밥");
  rerender(draw([{ menuKey: "spicy" }, meals[2]]));
  expect(screen.getByRole("link")).toHaveAttribute("href", "/campus/menu/noodle?date=2026-12-08");
  // 국밥과 짬뽕은 보정 점수가 모두 4점이므로 리뷰가 3개인 짬뽕이 앞선다.
  rerender(draw([menus[0]]));
  expect(screen.getByRole("link")).toHaveTextContent("홍 짬뽕");
  rerender(draw([], new Map()));
  expect(screen.getByRole("link")).toHaveTextContent("미역국");
});

test("updates day and night from the campus clock and refreshes the weather at :45", async () => {
  const observation = { temperature: 19, pty: 0, sky: 1, baseDate: "20261208", baseTime: "0500" };
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => observation }));
  const mildMenus = [...menus, { id: "mild", name: "제육덮밥", cafeteria: "맘스키친" }];
  const { rerender } = render(card("05:59", mildMenus));
  const section = await screen.findByRole("region", { name: "지금 한동" });
  expect(global.fetch).toHaveBeenCalledWith("/api/weather", expect.anything());
  expect(section).toHaveAttribute("data-night", "true");
  expect(section).toHaveTextContent("기상청 · 12/08 05:00 기준");
  expect(section).toHaveTextContent("맑음");
  const mildRecommendation = screen.getByRole("link");
  expect(mildRecommendation).toHaveAttribute("href", "/campus/menu/mild?date=2026-12-08");
  expect(mildRecommendation).toHaveTextContent("제육덮밥");
  expect(mildRecommendation).toHaveTextContent("맘스키친 | 현재 19°");
  rerender(card("06:00", mildMenus));
  expect(section).not.toHaveAttribute("data-night");
  rerender(card("06:44", []));
  expect(screen.queryByRole("link")).toBeNull();
  expect(global.fetch).toHaveBeenCalledTimes(1);

  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ temperature: 18, pty: 0, sky: 4 }) });
  rerender(card("06:45"));
  expect(await screen.findByText("흐림")).toBeVisible();
  expect(screen.getByRole("link")).toHaveTextContent("따뜻한 메뉴 추천");
  expect(screen.getByRole("link")).toHaveTextContent("든든한동 · 점심 | 현재 18°");
  expect(global.fetch).toHaveBeenCalledTimes(2);
  rerender(card("17:59"));
  await screen.findByText("맑음");
  rerender(card("18:00"));
  expect(section).toHaveAttribute("data-night", "true");
});

test("labels the saved observation, hides outdated advice and retries every five minutes across midnight", async () => {
  const saved = {
    stale: true, baseDate: "20261231", baseTime: "2200", temperature: 7, pty: 0, sky: 1,
    high: 12, low: 2, hourly: [{ time: "0100", temperature: 4, sky: 1, pty: 0 }],
  };
  const fresh = { ...saved, stale: false, baseDate: "20270101", baseTime: "0000", temperature: 5 };
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => saved })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...saved, baseTime: "2300" }) })
    .mockResolvedValueOnce({ ok: true, json: async () => fresh })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...fresh, sky: 4 }) });
  const { rerender } = render(card("23:58"));
  const section = await screen.findByRole("region", { name: "한동 이전 날씨" });
  expect(section).toHaveTextContent("기상청 이전 관측값 · 12/31 22:00 기준");
  expect(section).toHaveTextContent("7°");
  expect(section).not.toHaveTextContent(/현재|지금|최고|최저/);
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByRole("list")).toBeNull();
  rerender(card("00:02"));
  expect(global.fetch).toHaveBeenCalledTimes(1);
  rerender(card("00:03"));
  expect(await screen.findByText(/12\/31 23:00 기준/)).toBeVisible();
  rerender(card("00:07"));
  expect(global.fetch).toHaveBeenCalledTimes(2);

  rerender(card("00:08"));
  expect(await screen.findByRole("region", { name: "지금 한동" })).toHaveTextContent("기상청 · 01/01 00:00 기준");
  expect(section).toHaveTextContent("최고 12° · 최저 2°");
  expect(screen.getByRole("list", { name: "시간대별 날씨" })).toBeVisible();
  expect(screen.getByRole("link")).toHaveTextContent("현재 5°");
  rerender(card("00:44"));
  expect(global.fetch).toHaveBeenCalledTimes(3);
  rerender(card("00:45"));
  expect(await screen.findByText("흐림")).toBeVisible();
  expect(global.fetch).toHaveBeenCalledTimes(4);
});

test("uses the observation's time of day for stale weather and removes it when the server has no fallback", async () => {
  const observation = { baseDate: "20261208", baseTime: "1700", temperature: 5, pty: 0, sky: 1 };
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => observation })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...observation, stale: true }) })
    .mockResolvedValueOnce({ ok: false, status: 502 });
  const { rerender } = render(card("18:44"));
  expect(await screen.findByRole("link")).toHaveTextContent("현재 5°");
  rerender(card("18:45"));
  const previous = await screen.findByRole("region", { name: "한동 이전 날씨" });
  expect(previous).not.toHaveAttribute("data-night");
  expect(previous.querySelector("picture img")).toHaveAttribute("src", "/meteocons/flat/static/clear-day.svg");
  expect(screen.queryByRole("link")).toBeNull();
  rerender(card("18:49"));
  expect(global.fetch).toHaveBeenCalledTimes(2);
  rerender(card("18:50"));
  await waitFor(() => expect(screen.queryByRole("region")).toBeNull());
  expect(global.fetch).toHaveBeenCalledTimes(3);
});

test("retries after an outage without skipping the next :45 update", async () => {
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: false, status: 502 })
    .mockResolvedValueOnce({ ok: false, status: 502 })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ temperature: 4 }) });
  const { rerender } = render(card("13:43"));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
  rerender(card("13:45"));
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  rerender(card("13:49"));
  expect(global.fetch).toHaveBeenCalledTimes(2);
  rerender(card("13:50"));
  expect(await screen.findByText("4°")).toBeVisible();
  expect(global.fetch).toHaveBeenCalledTimes(3);
});

test("keeps a real zero reading when SKY is missing and avoids a false zero on invalid data", async () => {
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ temperature: 0, pty: 0, sky: null }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ temperature: null, pty: 0, sky: 1 }) });
  const { rerender } = render(card("12:44"));
  expect(await screen.findByText("0°")).toBeVisible();
  expect(screen.queryByText("맑음")).toBeNull();
  rerender(card("12:45"));
  await waitFor(() => expect(screen.queryByRole("region")).toBeNull());
});

test("pauses and resumes the moving weather icon", async () => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ temperature: 8, pty: 1, sky: 4 }) }));
  const { container } = render(card());
  const pause = await screen.findByRole("button", { name: "날씨 애니메이션 멈추기" });
  const icons = () => [...container.querySelectorAll("picture img")].map(img => img.getAttribute("src"));
  expect(icons()).toEqual(["/meteocons/line/animated/rain.svg"]);
  expect(container.querySelector("picture source")).toHaveAttribute("srcset", "/meteocons/line/static/rain.svg");
  fireEvent.click(pause);
  expect(icons()).toEqual(["/meteocons/line/static/rain.svg"]);
  fireEvent.click(screen.getByRole("button", { name: "날씨 애니메이션 다시 재생" }));
  expect(icons()).toEqual(["/meteocons/line/animated/rain.svg"]);
});

test("shows today's high and low and the hourly forecast above the menu pick", async () => {
  const hourly = [
    { time: "1500", temperature: 11.4, sky: 1, pty: 0 },
    { time: "1700", temperature: 8, sky: 4, pty: 4 },
    { time: "1900", temperature: 6, sky: 3, pty: 0 },
    { time: "2100", temperature: 4, sky: 4, pty: 3 },
  ];
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ temperature: 12, pty: 0, sky: 1, high: 13, low: 1, hourly }) }));
  render(card("13:20"));
  const section = await screen.findByRole("region", { name: "지금 한동" });
  expect(section).toHaveTextContent("최고 13° · 최저 1°");
  const hours = within(screen.getByRole("list", { name: "시간대별 날씨" })).getAllByRole("listitem");
  expect(hours.map(item => item.textContent)).toEqual(["지금12°", "15시11°", "17시8°", "19시6°", "21시4°"]);
  expect(within(hours[2]).getByRole("img")).toHaveAttribute("alt", "소나기");
  expect(within(hours[3]).getByRole("img")).toHaveAttribute("src", "/meteocons/fill/animated/partly-cloudy-night.svg");
  expect(within(hours[4]).getByRole("img")).toHaveAttribute("src", "/meteocons/fill/animated/snow.svg");
  fireEvent.click(screen.getByRole("button", { name: "날씨 애니메이션 멈추기" }));
  expect(within(hours[4]).getByRole("img")).toHaveAttribute("src", "/meteocons/fill/static/snow.svg");
  expect(screen.getByRole("list", { name: "시간대별 날씨" }).compareDocumentPosition(screen.getByRole("link")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test.each([
  ["06:00", 1, 0, "아침", "flat"],
  ["09:30", 1, 0, "오전", "fill"],
  ["13:00", 4, 0, "오후", "line"],
  ["16:59", 3, 0, "오후", "fill"],
  ["17:00", 1, 0, "저녁", "flat"],
  ["20:00", 1, 0, "밤", "monochrome"],
  ["05:59", 1, 1, "밤", "monochrome"],
])("at %s with sky %i and pty %i the card uses the %s palette and %s icons", async (time, sky, pty, slot, look) => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ temperature: 12, pty, sky }) }));
  const { container } = render(card(time));
  const section = await screen.findByRole("region", { name: "지금 한동" });
  expect(section).toHaveAttribute("data-time", slot);
  expect(section).toHaveAttribute("data-icons", look);
  expect(container.querySelector("picture img").getAttribute("src")).toMatch(new RegExp(`^/meteocons/${look}/animated/`));
});
