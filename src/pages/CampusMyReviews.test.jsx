import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

const originalFetch = global.fetch;
const dialogPrototype = HTMLDialogElement.prototype;
const originalShowModal = dialogPrototype.showModal;
const originalClose = dialogPrototype.close;
const signedIn = { enabled: true, user: { id: "school-student" } };
const menu = { id: "2026-12-07-hyoam-1-0", name: "우동", cafeteria: "한동라운지", date: "2026-12-07" };
const review = { id: "first", menu, rating: 4, text: "따끈한 우동", photoId: "photo", createdAt: "2026-12-07T03:01:00Z" };
const ok = body => ({ ok: true, json: async () => body });
const openList = () => render(<MemoryRouter initialEntries={["/campus/reviews"]}><App /></MemoryRouter>);

beforeEach(() => {
  jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  dialogPrototype.showModal = function () { this.setAttribute("open", ""); };
  dialogPrototype.close = function () {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  global.fetch = jest.fn();
});

afterEach(() => {
  dialogPrototype.showModal = originalShowModal;
  dialogPrototype.close = originalClose;
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

test("shows saved reviews and photos, removes the list after logout and links back after login", async () => {
  global.fetch.mockImplementation(async url => {
    if (url === "/api/auth") return ok(signedIn);
    if (url === "/api/auth?action=logout") return ok(null);
    if (url === "/api/reviews?mine=1") return ok([
      review, { ...review, id: "second", menu: { ...menu, id: null }, text: "이전 식단", photoId: null },
    ]);
    throw new Error(url);
  });
  openList();
  const list = within(await screen.findByRole("list", { name: "내가 작성한 리뷰" }));
  expect(list.getByText("따끈한 우동")).toBeVisible();
  expect(list.getByText("이전 식단")).toBeVisible();
  expect(list.getByRole("link", { name: "우동" })).toHaveAttribute("href", "/campus/menu/" + menu.id);
  expect(list.getByRole("img")).toHaveAttribute("src", "/api/reviews?photo=photo");
  expect(list.getAllByRole("button", { name: "우동 리뷰 삭제" })).toHaveLength(2);
  expect(list.getAllByRole("button", { name: "우동 리뷰 수정" })).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));
  const login = await screen.findByRole("link", { name: "학교 계정으로 로그인" });
  expect(login).toHaveAttribute("href", "/api/auth?action=login&returnTo=reviews");
  expect(screen.queryByText("따끈한 우동")).toBeNull();
});

test("edits the selected review, preserves its photo by default and supports removing it", async () => {
  const requests = [];
  global.fetch.mockImplementation(async (url, options) => {
    if (url === "/api/auth") return ok(signedIn);
    if (url === "/api/reviews?mine=1") return ok([review, { ...review, id: "second", text: "두 번째", photoId: null }]);
    requests.push([url, options.method, JSON.parse(options.body)]);
    return ok({ saved: true });
  });
  openList();
  const first = within((await screen.findAllByRole("listitem"))[0]);
  const edit = () => {
    fireEvent.click(first.getByRole("button", { name: "우동 리뷰 수정" }));
    return within(screen.getByRole("dialog", { name: "리뷰 수정" }));
  };
  const form = edit();
  expect(form.getByLabelText("별점")).toHaveValue("4");
  expect(form.getByLabelText("리뷰")).toHaveValue("따끈한 우동");
  expect(form.getByRole("img")).toHaveAttribute("src", "/api/reviews?photo=photo");
  fireEvent.change(form.getByLabelText("별점"), { target: { value: "5" } });
  fireEvent.change(form.getByLabelText("리뷰"), { target: { value: "  다시 먹고 싶어요.  " } });
  fireEvent.click(form.getByText("변경 저장"));
  expect(await first.findByText("다시 먹고 싶어요.")).toBeVisible();
  expect(first.getByText("★ 5.0")).toBeVisible();
  expect(first.getByRole("img")).toBeVisible();
  expect(screen.getByText("두 번째")).toBeVisible();
  const changes = { rating: 5, text: "다시 먹고 싶어요." };
  expect(requests).toEqual([["/api/reviews?id=first", "PATCH", changes]]);
  const remove = edit();
  fireEvent.click(remove.getByText("사진 제거"));
  fireEvent.click(remove.getByText("변경 저장"));
  await waitFor(() => expect(first.queryByRole("img")).toBeNull());
  expect(requests[1]).toEqual(["/api/reviews?id=first", "PATCH", { ...changes, photoBase64: null }]);
});

test("replaces the saved photo and keeps the new preview on later text-only edits", async () => {
  const createUrl = URL.createObjectURL;
  const revokeUrl = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => "blob:new-photo");
  URL.revokeObjectURL = jest.fn();
  const bodies = [];
  global.fetch.mockImplementation(async (url, options) => {
    if (url === "/api/auth") return ok(signedIn);
    if (url === "/api/reviews?mine=1") return ok([review]);
    bodies.push(JSON.parse(options.body));
    return ok({ saved: true });
  });
  const { unmount } = openList();
  try {
    const button = await screen.findByRole("button", { name: "우동 리뷰 수정" });
    fireEvent.click(button);
    const replacement = new File(["photo"], "new.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("사진 첨부 (선택)"), { target: { files: [replacement] } });
    fireEvent.click(screen.getByText("변경 저장"));
    await screen.findByText("리뷰를 수정했어요.");
    expect(bodies[0].photoBase64).toBe("cGhvdG8=");
    expect(screen.getByRole("img")).toHaveAttribute("src", "blob:new-photo");
    fireEvent.click(button);
    fireEvent.change(screen.getByLabelText("리뷰"), { target: { value: "사진을 바꿨어요." } });
    fireEvent.click(screen.getByText("변경 저장"));
    await screen.findByText("리뷰를 수정했어요.");
    expect(bodies[1]).not.toHaveProperty("photoBase64");
    expect(screen.getByRole("img")).toHaveAttribute("src", "blob:new-photo");
  } finally {
    unmount();
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = revokeUrl;
  }
});

test("keeps unsaved edits on error and dismisses the editor when the account changes", async () => {
  let account = signedIn;
  global.fetch.mockImplementation(async url => {
    if (url === "/api/auth") return ok(account);
    if (url === "/api/reviews?mine=1") return ok(account === signedIn ? [review] : []);
    return { ok: false, status: 503, json: async () => ({ error: "잠시 후 다시 시도해 주세요." }) };
  });
  openList();
  fireEvent.click(await screen.findByRole("button", { name: "우동 리뷰 수정" }));
  const field = screen.getByLabelText("리뷰");
  fireEvent.change(field, { target: { value: "수정 중" } });
  fireEvent.click(screen.getByText("변경 저장"));
  expect(await screen.findByText("잠시 후 다시 시도해 주세요.")).toBeVisible();
  expect(field).toHaveValue("수정 중");
  expect(within(screen.getByRole("listitem")).getByText("따끈한 우동")).toBeVisible();
  account = { enabled: true, user: { id: "second-user" } };
  fireEvent.focus(window);
  expect(await screen.findByText("아직 작성한 리뷰가 없어요.")).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("따끈한 우동")).toBeNull();
});

test("only deletes after confirmation, keeps failed rows and retries the same review", async () => {
  const remove = jest.fn().mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce({ ok: true, status: 204 });
  global.fetch.mockImplementation(async (url, options) => {
    if (url === "/api/auth") return ok(signedIn);
    if (url === "/api/reviews?mine=1") return ok([review, { ...review, id: "second", text: "두 번째" }]);
    return remove(url, options.method);
  });
  openList();
  const second = within((await screen.findAllByRole("listitem"))[1]);
  fireEvent.click(second.getByText("삭제"));
  fireEvent.click(second.getByText("취소"));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(second.getByText("삭제"));
  fireEvent.click(second.getByText("삭제 확인"));
  expect(await screen.findByText(/리뷰를 삭제하지 못했어요/)).toBeVisible();
  expect(second.getByText("두 번째")).toBeVisible();
  fireEvent.click(second.getByText("삭제 확인"));
  expect(await screen.findByText("리뷰를 삭제했어요.")).toBeVisible();
  expect(screen.getByText("따끈한 우동")).toBeVisible();
  expect(screen.queryByText("두 번째")).toBeNull();
  expect(remove.mock.calls).toEqual(Array(2).fill(["/api/reviews?id=second", "DELETE"]));
});

test.each(["수정", "삭제"])("removes private data when the session expires during %s", async action => {
  global.fetch.mockImplementation(async url => {
    if (url === "/api/auth") return ok(signedIn);
    if (url === "/api/reviews?mine=1") return ok([review]);
    return { ok: false, status: 401, json: async () => ({}) };
  });
  openList();
  fireEvent.click(await screen.findByRole("button", { name: `우동 리뷰 ${action}` }));
  fireEvent.click(screen.getByText(action === "수정" ? "변경 저장" : "삭제 확인"));
  expect(await screen.findByRole("link", { name: "학교 계정으로 로그인" })).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("따끈한 우동")).toBeNull();
});

test("retries a failed read and clears private reviews if the account changes", async () => {
  let account = signedIn;
  let response = { ok: false, status: 503 };
  global.fetch.mockImplementation(async url => url === "/api/auth" ? ok(account) : response);
  openList();
  const retry = await screen.findByRole("button", { name: "다시 시도" });
  response = ok([review]);
  fireEvent.click(retry);
  expect(await screen.findByText("따끈한 우동")).toBeVisible();
  account = { enabled: true, user: { id: "another-student" } };
  response = ok([]);
  fireEvent.focus(window);
  expect(await screen.findByText("아직 작성한 리뷰가 없어요.")).toBeVisible();
  expect(screen.queryByText("따끈한 우동")).toBeNull();
});

test("does not request a private list when school login is disabled", async () => {
  global.fetch.mockResolvedValue(ok({ enabled: false, user: null }));
  openList();
  expect(await screen.findByText(/현재 학교 계정 로그인을 사용할 수 없어요/)).toBeVisible();
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("link", { name: /로그인/ })).toBeNull();
});

test("an expired session returns the list and header to the signed-out state", async () => {
  global.fetch.mockImplementation(async url => url === "/api/auth" ? ok(signedIn) : { ok: false, status: 401 });
  openList();
  expect(await screen.findByRole("link", { name: "학교 계정으로 로그인" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "로그아웃" })).toBeNull();
});

test("marks only the current account's reviews on menu details and clears the mark on logout", async () => {
  let loggedIn = true;
  global.fetch.mockImplementation(async url => {
    if (url === "/api/auth") return ok(signedIn);
    if (url === "/api/auth?action=logout") {
      loggedIn = false;
      return ok(null);
    }
    if (url.startsWith("/api/menus?")) return ok({ items: [{ ...menu, cafeteria: "맘스키친" }] });
    return ok([{ product_id: menu.id, rating: 5, review_text: "내 글", mine: loggedIn },
      { product_id: menu.id, rating: 4, review_text: "다른 글", mine: false }]);
  });
  render(<MemoryRouter initialEntries={["/campus/menu/" + menu.id]}><App /></MemoryRouter>);
  expect(await screen.findByText("내 리뷰")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));
  await waitFor(() => expect(screen.queryByText("내 리뷰")).toBeNull());
  expect(await screen.findByText("다른 글")).toBeVisible();
});
