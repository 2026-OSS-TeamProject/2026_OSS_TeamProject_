import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { campusToday } from "./data/useCampusMenus";

test.each([
  ["2026-12-02T12:00:00+09:00", "2026-12-02", "점심", "11:00–14:30", "집계 중"],
  ["2026-12-02T15:00:00+09:00", "2026-12-02", "점심", "11:00–14:30", "마감"],
  ["2026-12-02T18:00:00+09:00", "2026-12-02", "저녁", "17:00–20:30", "집계 중"],
  ["2026-12-02T09:00:00+09:00", "2026-12-01", "저녁", "17:00–20:30", "마감"],
])("ranks only the current meal's reviews at %s", async (time, date, meal, hours, status) => {
  const originalFetch = global.fetch;
  const clock = jest.spyOn(Date, "now").mockReturnValue(Date.parse(time));
  const scroll = jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => [
      { menuKey: "b", id: `${date}-hyoam-1-1`, cafeteria: "한동라운지", name: "홍짬뽕", average: 4.5, count: 10, score: 4.25 },
      { menuKey: "d", id: `${date}-haksik-3-0`, cafeteria: "H:plate", name: "등심돈까스", average: 4.7, count: 3, score: 4 },
    ],
  }));

  try {
    render(<MemoryRouter initialEntries={["/campus/ranking"]}><App /></MemoryRouter>);
    const table = await screen.findByRole("table", { name: `${meal} 인기 메뉴` });
    const links = within(table).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["홍짬뽕", "등심돈까스"]);
    expect(links[0]).toHaveAttribute("href", `/campus/menu/${date}-hyoam-1-1`);
    expect(within(links[0].closest("tr")).getByText("4.5 / 10개")).toBeInTheDocument();
    expect(within(table).queryByText("4.25")).not.toBeInTheDocument();
    expect(screen.getByText(`${date.slice(5)} ${meal} · ${hours} 사이 작성된 리뷰 · ${status}`)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: meal === "점심" ? "저녁" : "점심" })).not.toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(`/api/ranking?date=${date}&meal=${meal}`, expect.anything());
  } finally {
    global.fetch = originalFetch;
    clock.mockRestore();
    scroll.mockRestore();
  }
});

test("refreshes the ranking every 10 minutes and moves to dinner after 17:00", async () => {
  const originalFetch = global.fetch;
  jest.useFakeTimers("modern");
  jest.setSystemTime(Date.parse("2026-12-02T16:55:00+09:00"));
  const scroll = jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  global.fetch = jest.fn(async (url) => ({
    ok: true,
    json: async () => !String(url).startsWith("/api/ranking") ? [] : url.includes("저녁")
      ? [{ menuKey: "n", id: "2026-12-02-hyoam-2-0", cafeteria: "한동라운지", name: "닭강정", average: 4, count: 2, score: 3.5 }]
      : [{ menuKey: "b", id: "2026-12-02-hyoam-1-1", cafeteria: "한동라운지", name: "홍짬뽕", average: 4.5, count: 10, score: 4.25 }],
  }));
  const rankingCalls = () => global.fetch.mock.calls.map(([url]) => url).filter(url => String(url).startsWith("/api/ranking"));

  try {
    render(<MemoryRouter initialEntries={["/campus/ranking"]}><App /></MemoryRouter>);
    expect(await screen.findByRole("link", { name: "홍짬뽕" })).toBeInTheDocument();
    expect(rankingCalls()).toEqual(["/api/ranking?date=2026-12-02&meal=점심"]);

    act(() => { jest.advanceTimersByTime(10 * 60 * 1000); });
    const table = await screen.findByRole("table", { name: "저녁 인기 메뉴" });
    expect(await within(table).findByRole("link", { name: "닭강정" })).toBeInTheDocument();
    expect(screen.getByText("12-02 저녁 · 17:00–20:30 사이 작성된 리뷰 · 집계 중")).toBeInTheDocument();
    expect(rankingCalls()).toEqual(["/api/ranking?date=2026-12-02&meal=점심", "/api/ranking?date=2026-12-02&meal=저녁"]);
  } finally {
    jest.useRealTimers();
    global.fetch = originalFetch;
    scroll.mockRestore();
  }
});

test("weather uses the selected meal's ranking and falls back to weighted reviews without a ranking", async () => {
  const originalFetch = global.fetch;
  const clock = jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-02T12:00:00+09:00"));
  const scroll = jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  const items = [
    { id: "tray", meal: "아침", name: "아침 식단", components: ["미역국"] },
    { id: "porridge", meal: "아침", name: "소고기죽" },
    { id: "soup", name: "돼지국밥" }, { id: "noodles", name: "우동" },
  ];
  const reviews = Object.entries({ tray: [5], porridge: [4, 4, 5], noodles: [4, 4] })
    .flatMap(([product_id, ratings]) => ratings.map(rating => ({ product_id, rating })));
  global.fetch = jest.fn(async url => {
    if (url === "/api/weather") return { ok: true, json: async () => ({ temperature: 8, pty: 0 }) };
    if (url.startsWith("/api/menus?")) return { ok: true, json: async () => ({ items }) };
    if (url.startsWith("/api/reviews?")) return { ok: true, json: async () => reviews };
    if (url === "/api/ranking?date=2026-12-02&meal=점심") return { ok: true, json: async () => [{ id: "soup" }] };
    return { ok: false };
  });
  try {
    render(<MemoryRouter initialEntries={["/campus"]}><App /></MemoryRouter>);
    const weather = within(await screen.findByRole("region", { name: "지금 한동" }));
    expect(await weather.findByRole("link", { name: /돼지국밥/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "저녁" }));
    expect(await weather.findByRole("link", { name: /우동/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "아침" }));
    expect(await weather.findByRole("link", { name: /소고기죽/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "이전 주" }));
    expect(await screen.findByRole("heading", { name: "날짜별 식단" })).toBeVisible();
    expect(weather.queryByRole("link")).toBeNull();
    expect(global.fetch.mock.calls.map(([url]) => url).filter(url => url.startsWith("/api/ranking"))).toEqual([
      "/api/ranking?date=2026-12-02&meal=점심", "/api/ranking?date=2026-12-02&meal=저녁",
    ]);
  } finally {
    global.fetch = originalFetch;
    clock.mockRestore();
    scroll.mockRestore();
  }
});

test.each(["/", "/campus?layout=compact", "/campus?ratings=sample"])("preserves the menu state when returning from a dish on %s", async (location) => {
  const originalFetch = global.fetch;
  const originalBaseUrl = process.env.REACT_APP_BASE_URL;
  const hasReviews = location === "/";
  const hasSampleRatings = location.includes("ratings=sample");
  const meal = hasReviews ? "저녁" : "점심";
  const mealIndex = hasReviews ? 2 : 1;
  const today = campusToday();
  const menuId = `${today}-haksik-${mealIndex}`;
  const clock = jest.spyOn(Date, "now").mockReturnValue(Date.parse(`${today}T${hasReviews ? "18" : "12"}:00:00+09:00`));
  if (hasReviews) process.env.REACT_APP_BASE_URL = "https://reviews.example.test";
  else delete process.env.REACT_APP_BASE_URL;
  const scroll = jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  const originalShowModal = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn((file) => `blob:${file.name}`);
  URL.revokeObjectURL = jest.fn();
  const showModal = jest.fn(function () { this.setAttribute("open", ""); });
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  const haksik = [{}, {}, {}, { menu_kor: "등심돈까스\n우동\n라면" }];
  haksik[mealIndex] = { menu_kor: "미트볼\n콩나물국", price: "4,200 원", kcal: "450 kcal" };
  global.fetch = jest.fn(async (url) => ({
    ok: true,
    json: async () => {
      if (url.endsWith("/reviews")) return [
        { product_id: menuId, rating: 5, review_text: "맛있게 먹었어요.", created_at: `${today}T03:34:00.000Z` },
        { product_id: menuId, rating: 4, review_text: "간이 적당했어요." },
        { product_id: menuId, rating: 0 },
        { product_id: "another-menu", rating: 1 },
      ];
      if (url.includes("smart.handong.edu")) return { haksik, moms: [] };
      if (url === "/api/weather") return { temperature: 15, pty: 0, sky: 1 };
      return {};
    },
  }));

  try {
    render(<MemoryRouter initialEntries={[location]}><App /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "오늘의 식단" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: meal })).toHaveAttribute("aria-pressed", "true");

    fireEvent.change(screen.getByRole("searchbox", { name: "메뉴 검색" }), { target: { value: "콩나물국" } });
    const dish = await screen.findByRole("link", { name: /미트볼/ });
    const ratingText = hasSampleRatings ? "★ 4.6" : hasReviews ? "★ 4.5" : "리뷰 조회 불가";
    expect(await within(dish).findByText(ratingText)).toBeInTheDocument();
    expect(within(dish).getByText("450 kcal")).toBeInTheDocument();
    expect(within(dish).queryByText(/4,200원/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /든든한동.*운영 중/ })).toBeInTheDocument();
    if (hasSampleRatings || hasReviews) {
      expect(within(dish).getByText(`리뷰 ${hasSampleRatings ? 5 : 2}개`)).toBeInTheDocument();
    }
    expect(Boolean(screen.queryByText("샘플 별점 · 화면 확인용 예시"))).toBe(hasSampleRatings);
    fireEvent.click(dish);
    expect(await screen.findByRole("heading", { name: `${meal} 식단` })).toBeInTheDocument();
    expect(screen.getByText("미트볼")).toBeInTheDocument();
    expect(screen.getByText("콩나물국")).toBeInTheDocument();
    expect(screen.getByText("4,200원 · 450 kcal")).toBeInTheDocument();
    if (hasSampleRatings) expect(screen.getByRole("button", { name: "리뷰 작성" })).toBeInTheDocument();
    else expect(screen.queryByRole("button", { name: "리뷰 작성" })).toBeNull();
    if (hasSampleRatings || hasReviews) {
      const count = hasSampleRatings ? 5 : 2;
      const reviews = await screen.findByRole("region", { name: `리뷰 ${count}개` });
      expect(within(reviews).getAllByRole("listitem")).toHaveLength(count);
      expect(within(reviews).getByText(hasSampleRatings ? "따뜻할 때 먹으니 맛있었어요." : "맛있게 먹었어요.")).toBeInTheDocument();
      if (hasReviews) {
        expect(within(reviews).getByText(`${today.slice(5)} 12:34`)).toHaveAttribute("datetime", `${today}T03:34:00.000Z`);
        expect(within(reviews).getAllByRole("listitem")[1].querySelector("time")).toBeNull();
      }
    } else {
      expect(await screen.findByText("리뷰 정보를 확인할 수 없어요.")).toBeInTheDocument();
    }

    const backLink = screen.getByRole("link", { name: "식단으로 돌아가기" });
    expect(new URL(backLink.href).searchParams.get("layout")).toBe(
      location.includes("layout=compact") ? "compact" : null
    );
    expect(new URL(backLink.href).searchParams.get("ratings")).toBe(hasSampleRatings ? "sample" : null);
    fireEvent.click(backLink);
    expect(screen.getByRole("searchbox", { name: "메뉴 검색" })).toHaveValue("콩나물국");
    expect(await screen.findByRole("link", { name: /미트볼/ })).toBeInTheDocument();

    if (hasSampleRatings) {
      fireEvent.change(screen.getByRole("searchbox", { name: "메뉴 검색" }), { target: { value: "" } });
      const cards = screen.getByRole("group", { name: "식당별 메뉴" });
      expect(within(cards).getByRole("heading", { name: "든든한동" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /H:plate/ }));
      expect(within(cards).queryByRole("heading", { name: "든든한동" })).not.toBeInTheDocument();
      expect(within(cards).getByRole("heading", { name: "H:plate" })).toBeInTheDocument();
      const firstReview = screen.getByRole("link", { name: /라면.*첫 리뷰 남기기/ });
      expect(within(firstReview).getByText("리뷰 0개")).toBeInTheDocument();
      fireEvent.click(firstReview);
      expect(await screen.findByRole("heading", { name: "라면" })).toBeInTheDocument();
      const create = within(await screen.findByRole("dialog", { name: "리뷰 작성" }));
      expect(showModal).toHaveBeenCalledTimes(1);

      fireEvent.click(create.getByRole("radio", { name: "4점" }));
      fireEvent.change(create.getByLabelText("리뷰"), { target: { value: "면이 쫄깃했어요." } });
      const attachment = create.getByLabelText("사진 첨부 (선택)");
      fireEvent.change(attachment, { target: { files: [new File(["text"], "note.txt", { type: "text/plain" })] } });
      expect(create.getByRole("status")).toHaveTextContent("3MB 이하");
      const photo = new File(["photo"], "ramen.png", { type: "image/png" });
      fireEvent.change(attachment, { target: { files: [photo] } });
      expect(create.getByRole("img", { name: "리뷰 첨부 사진" })).toHaveAttribute("src", "blob:ramen.png");
      fireEvent.click(create.getByRole("button", { name: "리뷰 등록" }));
      expect(screen.getByText("내 리뷰")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("img", { name: "리뷰 첨부 사진" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("link", { name: "나의 리뷰" }));
      expect(screen.getByText("면이 쫄깃했어요.")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "리뷰 첨부 사진" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("link", { name: "라면 리뷰 수정" }));
      const edit = within(await screen.findByRole("dialog", { name: "리뷰 수정" }));
      expect(edit.getByRole("radio", { name: "4점" })).toBeChecked();
      expect(edit.getByLabelText("리뷰")).toHaveValue("면이 쫄깃했어요.");
      expect(edit.getByRole("img", { name: "리뷰 첨부 사진" })).toHaveAttribute("src", "blob:ramen.png");
      const replacement = new File(["photo"], "ramen-new.webp", { type: "image/webp" });
      fireEvent.change(edit.getByLabelText("사진 첨부 (선택)"), { target: { files: [replacement] } });
      expect(edit.getByRole("img", { name: "리뷰 첨부 사진" })).toHaveAttribute("src", "blob:ramen-new.webp");
      fireEvent.click(edit.getByRole("button", { name: "사진 제거" }));
      expect(edit.queryByRole("img", { name: "리뷰 첨부 사진" })).not.toBeInTheDocument();
      fireEvent.click(edit.getByRole("radio", { name: "5점" }));
      fireEvent.change(edit.getByLabelText("리뷰"), { target: { value: "국물도 맛있었어요." } });
      fireEvent.click(edit.getByRole("button", { name: "변경 저장" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("link", { name: "나의 리뷰" }));
      expect(screen.getByText("국물도 맛있었어요.")).toBeInTheDocument();
      expect(screen.getByText("★ 5.0")).toBeInTheDocument();
      expect(screen.queryByRole("img", { name: "리뷰 첨부 사진" })).not.toBeInTheDocument();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:ramen.png");

      fireEvent.click(screen.getByRole("button", { name: "라면 리뷰 삭제" }));
      expect(screen.getByRole("group", { name: "라면 리뷰 삭제 확인" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "삭제 확인" }));
      expect(screen.getByText("아직 작성한 리뷰가 없어요.")).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("link", { name: "랭킹" }));
    expect(screen.getByRole("heading", { name: "리뷰 랭킹" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "나의 리뷰" }));
    expect(screen.getByRole("heading", { name: "나의 리뷰" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "나의 리뷰" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("link", { name: "홈" }));
    expect(screen.getByRole("heading", { name: "오늘의 식단" })).toBeInTheDocument();
  } finally {
    global.fetch = originalFetch;
    if (originalBaseUrl === undefined) delete process.env.REACT_APP_BASE_URL;
    else process.env.REACT_APP_BASE_URL = originalBaseUrl;
    if (originalShowModal === undefined) delete HTMLDialogElement.prototype.showModal;
    else HTMLDialogElement.prototype.showModal = originalShowModal;
    if (originalClose === undefined) delete HTMLDialogElement.prototype.close;
    else HTMLDialogElement.prototype.close = originalClose;
    if (originalCreateObjectURL === undefined) delete URL.createObjectURL;
    else URL.createObjectURL = originalCreateObjectURL;
    if (originalRevokeObjectURL === undefined) delete URL.revokeObjectURL;
    else URL.revokeObjectURL = originalRevokeObjectURL;
    clock.mockRestore();
    scroll.mockRestore();
  }
});

test("saves and reloads a first review with its attached photo", async () => {
  const date = "2026-12-04";
  const menuId = date + "-haksik-1";
  const originalFetch = global.fetch;
  const originalCrypto = Object.getOwnPropertyDescriptor(window, "crypto");
  const originalShow = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => "blob:meal-photo");
  URL.revokeObjectURL = jest.fn();
  const scroll = jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  const requestId = "c73e1035-db4b-4099-a5ec-7e0a6343bb09";
  Object.defineProperty(window, "crypto", { configurable: true, value: { randomUUID: () => requestId } });
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  const rows = [];
  global.fetch = jest.fn(async (url, options) => {
    if (url === "/api/auth") return { ok: true, json: async () => ({ enabled: true, user: { id: "student" } }) };
    if (url === "/api/reviews" && options.method === "POST") {
      const review = JSON.parse(options.body);
      rows.push({ product_id: review.menuId, rating: review.rating, review_text: review.text, photo_id: review.photoBase64 === "cGhvdG8=" ? review.requestId : null });
      return { ok: true, json: async () => ({ saved: true }) };
    }
    return { ok: true, json: async () => url.startsWith("/api/menus?")
      ? { items: [{ id: menuId, menuKey: menuId, cafeteria: "든든한동", name: "점심 식단", meal: "점심" }] }
      : rows.slice() };
  });
  try {
    const entry = { pathname: "/campus/menu/" + menuId, search: "?date=" + date, state: { writeReview: true } };
    const page = () => render(<MemoryRouter initialEntries={[entry]}><App /></MemoryRouter>);
    const initial = page();
    fireEvent.click(await screen.findByRole("button", { name: "첫 리뷰 남기기" }));
    const form = within(screen.getByRole("dialog"));
    fireEvent.click(form.getByRole("radio", { name: "4점" }));
    fireEvent.change(form.getByLabelText("리뷰"), { target: { value: "저장된 첫 리뷰" } });
    const photo = new File(["photo"], "meal.png", { type: "image/png" });
    fireEvent.change(form.getByLabelText("사진 첨부 (선택)"), { target: { files: [photo] } });
    expect(form.getByRole("img", { name: "리뷰 첨부 사진" })).toHaveAttribute("src", "blob:meal-photo");
    fireEvent.click(form.getByRole("button", { name: "리뷰 등록" }));
    expect(await screen.findByText("저장된 첫 리뷰", { selector: "li p" })).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    initial.unmount();
    page();
    expect(await screen.findByText("저장된 첫 리뷰", { selector: "li p" })).toBeVisible();
    expect(screen.getByRole("img", { name: "리뷰 첨부 사진" })).toHaveAttribute("src", `/api/reviews?photo=${requestId}`);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(rows).toHaveLength(1);
  } finally {
    global.fetch = originalFetch;
    if (originalCrypto) Object.defineProperty(window, "crypto", originalCrypto);
    else delete window.crypto;
    HTMLDialogElement.prototype.showModal = originalShow;
    HTMLDialogElement.prototype.close = originalClose;
    if (originalCreateObjectURL === undefined) delete URL.createObjectURL;
    else URL.createObjectURL = originalCreateObjectURL;
    if (originalRevokeObjectURL === undefined) delete URL.revokeObjectURL;
    else URL.revokeObjectURL = originalRevokeObjectURL;
    scroll.mockRestore();
  }
});
