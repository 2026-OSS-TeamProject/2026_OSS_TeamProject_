import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

const originalFetch = global.fetch;
const dialog = HTMLDialogElement.prototype;
const originalShow = dialog.showModal;
const originalClose = dialog.close;
const menu = { id: "2026-12-07-moms-1-0", name: "우동", cafeteria: "맘스키친" };
const ok = body => ({ ok: true, json: async () => body });
const open = path => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

beforeEach(() => {
  jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  dialog.showModal = function () { this.setAttribute("open", ""); };
  dialog.close = function () { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
});
afterEach(() => {
  global.fetch = originalFetch;
  dialog.showModal = originalShow;
  dialog.close = originalClose;
  jest.restoreAllMocks();
});

test("signed-out guests can edit and delete their review on a menu, not another visitor's photo review", async () => {
  const mine = { product_id: menu.id, editable_id: "first", rating: 3, review_text: "내 글", photo_id: "first" };
  const other = { product_id: menu.id, rating: 4, review_text: "다른 글", photo_id: "second" };
  let rows = [mine, other];
  const changes = [];
  global.fetch = jest.fn(async (url, options) => {
    if (url === "/api/auth") return ok({ enabled: false, user: null });
    if (url.startsWith("/api/menus?")) return ok({ items: [menu] });
    if (url.startsWith("/api/reviews?date=")) return ok(rows);
    const body = options.body && JSON.parse(options.body);
    changes.push([url, options.method, body]);
    if (options.method === "PATCH") {
      rows = [{ ...mine, rating: body.rating, review_text: body.text, photo_id: null }, other];
      return ok({ saved: true });
    }
    rows = [other];
    return { ok: true, status: 204 };
  });
  open("/campus/menu/" + menu.id);
  fireEvent.click(await screen.findByRole("button", { name: "우동 리뷰 수정" }));
  const editor = within(screen.getByRole("dialog", { name: "리뷰 수정" }));
  expect(editor.getByLabelText("별점")).toHaveValue("3");
  expect(editor.getByLabelText("리뷰")).toHaveValue("내 글");
  fireEvent.change(editor.getByLabelText("별점"), { target: { value: "5" } });
  fireEvent.change(editor.getByLabelText("리뷰"), { target: { value: "수정한 글" } });
  fireEvent.click(editor.getByText("사진 제거"));
  fireEvent.click(editor.getByText("변경 저장"));
  expect(await screen.findByText("수정한 글")).toBeVisible();
  expect(changes).toEqual([["/api/reviews?id=first", "PATCH", { rating: 5, text: "수정한 글", photoBase64: null }]]);
  expect(screen.getByRole("img")).toHaveAttribute("src", "/api/reviews?photo=second");
  fireEvent.click(screen.getByRole("button", { name: "우동 리뷰 삭제" }));
  fireEvent.click(within(screen.getByRole("group", { name: "우동 리뷰 삭제 확인" })).getByText("취소"));
  expect(changes).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "우동 리뷰 삭제" }));
  fireEvent.click(screen.getByText("삭제 확인"));
  await waitFor(() => expect(screen.queryByText("수정한 글")).toBeNull());
  expect(changes[1]).toEqual(["/api/reviews?id=first", "DELETE", undefined]);
  expect(screen.getByText("다른 글")).toBeVisible();
  expect(screen.queryByText("수정")).toBeNull();
  expect(screen.queryByText("삭제")).toBeNull();
});

test("my reviews keeps the selected row on a failed delete and removes only that row on retry", async () => {
  const review = { id: "a", menu, text: "첫 번째", rating: 5 };
  const remove = jest.fn().mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce({ ok: true, status: 204 });
  global.fetch = jest.fn(async (url, options) => {
    if (url === "/api/auth") return ok({ enabled: true, user: null });
    if (url === "/api/reviews?mine=1") return ok([review, { ...review, id: "b", text: "두 번째" }]);
    return remove(url, options.method);
  });
  open("/campus/reviews");
  const second = within((await screen.findAllByRole("listitem"))[1]);
  fireEvent.click(second.getByText("삭제"));
  fireEvent.click(second.getByText("삭제 확인"));
  expect(await screen.findByRole("alert")).toHaveTextContent("삭제하지 못했어요");
  expect(second.getByText("두 번째")).toBeVisible();
  fireEvent.click(second.getByText("삭제 확인"));
  expect(await screen.findByText("리뷰를 삭제했어요.")).toBeVisible();
  expect(screen.getByText("첫 번째")).toBeVisible();
  expect(screen.queryByText("두 번째")).toBeNull();
  expect(remove.mock.calls).toEqual(Array(2).fill(["/api/reviews?id=b", "DELETE"]));
});
