import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

const originalFetch = global.fetch;
const id = "2026-12-07-hyoam-1-0";

function openMenu(cafeteria, name) {
  const menu = { id, cafeteria, name, meal: "점심" };
  global.fetch = jest.fn(async url => ({
    ok: true,
    json: async () => {
      if (url.startsWith("/api/menus?")) return { items: [menu] };
      if (url.startsWith("/api/nutrition?")) return { items: [{
        dish: "짜장면 (보통)",
        nutrients: { name: "짜장면", servingSize: "100mL", kcal: "153.000", carbs: "29.14", fat: "0", sodium: null },
      }] };
      return [{ product_id: id, rating: 4, review_text: "기존 리뷰" }];
    },
  }));
  jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  render(<MemoryRouter initialEntries={["/campus/menu/" + id]}><App /></MemoryRouter>);
}

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

test("shows only regular nutrition with its source unit and keeps the original review", async () => {
  openMenu("한동라운지", "짜장면/짜장면곱배기");
  expect(await screen.findByText("기존 리뷰")).toBeVisible();
  const region = within(await screen.findByRole("region", { name: "영양정보" }));
  expect(await region.findByText("짜장면 (보통)")).toBeVisible();
  expect(region.getByText("100mL 기준")).toBeVisible();
  expect(region.getByText("153")).toHaveTextContent("153 kcal");
  expect(region.getByText("0")).toHaveTextContent("0 g");
  expect(region.getAllByLabelText("정보 없음")).toHaveLength(2);
  expect(region.queryByText(/곱배기/)).toBeNull();
});

test.each([["한동라운지", "짜장면곱배기"], ["맘스키친", "짜장면"]])(
  "skips nutrition for %s %s", async (cafeteria, name) => {
    openMenu(cafeteria, name);
    expect(await screen.findByText("기존 리뷰")).toBeVisible();
    expect(screen.queryByRole("region", { name: "영양정보" })).toBeNull();
    expect(global.fetch).not.toHaveBeenCalledWith(expect.stringContaining("/api/nutrition"), expect.anything());
  },
);
