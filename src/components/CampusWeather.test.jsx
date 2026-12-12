import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CampusWeather from "./CampusWeather";

const originalFetch = global.fetch;
const menus = [
  { id: "cold", name: "냉면", cafeteria: "맘스키친" },
  { id: "warm", name: "점심 식단", components: ["미역국", "쌀밥"], cafeteria: "든든한동" },
];

function card(time = "12:00", meals = menus) {
  return (
    <MemoryRouter>
      <CampusWeather menus={meals} search="?date=2026-12-08" time={time} />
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
  expect(recommendation).toHaveTextContent("미역국 · 점심 식단");
  expect(recommendation).toHaveTextContent("강수가 관측됐어요.");
  expect(screen.getByRole("region")).toHaveAttribute("data-sky", label);
});

test("updates day and night from the campus clock and refreshes the weather at :45", async () => {
  const observation = { temperature: 19, pty: 0, sky: 1, baseDate: "20261208", baseTime: "0500" };
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => observation }));
  const { rerender } = render(card("05:59"));
  const section = await screen.findByRole("region", { name: "지금 한동" });
  expect(global.fetch).toHaveBeenCalledWith("/api/weather", expect.anything());
  expect(section).toHaveAttribute("data-night", "true");
  expect(section).toHaveTextContent("기상청 · 12/08 05:00 기준");
  expect(section).toHaveTextContent("맑음");
  const coldRecommendation = screen.getByRole("link");
  expect(coldRecommendation).toHaveAttribute("href", "/campus/menu/cold?date=2026-12-08");
  expect(coldRecommendation).toHaveTextContent("냉면");
  expect(coldRecommendation).toHaveTextContent("기온이 18°C를 넘어요.");
  rerender(card("06:00"));
  expect(section).not.toHaveAttribute("data-night");
  rerender(card("06:44", []));
  expect(screen.queryByRole("link")).toBeNull();
  expect(global.fetch).toHaveBeenCalledTimes(1);

  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ temperature: 18, pty: 0, sky: 4 }) });
  rerender(card("06:45"));
  expect(await screen.findByText("흐림")).toBeVisible();
  expect(screen.getByRole("link")).toHaveTextContent("따뜻한 메뉴 추천");
  expect(screen.getByRole("link")).toHaveTextContent("기온이 18°C 이하예요.");
  expect(global.fetch).toHaveBeenCalledTimes(2);
  rerender(card("17:59"));
  await screen.findByText("맑음");
  rerender(card("18:00"));
  expect(section).toHaveAttribute("data-night", "true");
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
