import { fetchCampusMenus } from "./campusMenus";
import { parseCampusMenus } from "./campusMenuFormat";

const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });

test("reads the lounge lunch and dinner separately and skips the staff menu and notices", async () => {
  const hyoam = [
    { menu_kor: "교직원 정식" },
    { menu_kor: "<원산지:게시판참조>\r\n짜장면\r\n홍짬뽕" },
    { menu_kor: "돼지국밥" },
  ];
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, json: async () => ({ haksik: [], moms: [], hyoam }),
  });
  const menus = await fetchCampusMenus("2026-12-03");

  expect(global.fetch).toHaveBeenCalledWith(
    "https://smart.handong.edu/api/service/menu?date=20261203", expect.anything()
  );
  expect(menus.map(({ id, cafeteria, meal, name }) => [id, cafeteria, meal, name])).toEqual([
    ["2026-12-03-hyoam-1-0", "한동라운지", "점심", "짜장면"],
    ["2026-12-03-hyoam-1-1", "한동라운지", "점심", "홍짬뽕"],
    ["2026-12-03-hyoam-2-0", "한동라운지", "저녁", "돼지국밥"],
  ]);
});

test.each([undefined, [null, { menu_kor: "<원산지:게시판참조>" }, { menu_kor: null }]])(
  "keeps other cafeterias available when the lounge has no menu (%j)", async (hyoam) => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true, json: async () => ({ haksik: [], moms: [null, { menu_kor: "수제버거" }], hyoam }),
    });
    const menus = await fetchCampusMenus("2026-12-05");
    expect(menus.map(({ cafeteria, name }) => [cafeteria, name])).toEqual([["맘스키친", "수제버거"]]);
  }
);

test("stores a tray per meal, rice as a meal detail and only reuses single dishes", () => {
  const lunch = { menu_kor: "참치김치볶음\n쌀밥\n미역국" };
  const choices = { menu_kor: "김치찌개\n우동\n돈까스\n현미밥\n* 오늘의 반찬\n- 김치" };
  const source = { haksik: [null, lunch, lunch, null, { menu_kor: "우동" }, { menu_kor: "순살찜닭" }],
    moms: [null, choices], hyoam: [null, { menu_kor: "세트A(짜장+탕수육)" }] };
  const first = parseCampusMenus(source, "2026-12-03");
  const next = parseCampusMenus(source, "2026-12-04");
  const dish = (menus, cafe, name) => menus.find(m => m.cafeteria === cafe && m.name === name);
  expect(first[0].components).toEqual(["참치김치볶음", "쌀밥", "미역국"]);
  expect(first[0].menuKey).not.toBe(first[1].menuKey);
  expect(first[0].menuKey).not.toBe(next[0].menuKey);
  expect(first.some(m => ["현미밥", "김치", "미역국"].includes(m.name))).toBe(false);
  expect(dish(first, "맘스키친", "우동").rice).toBe("현미밥");
  expect(dish(first, "맘스키친", "우동").menuKey).not.toBe(dish(first, "Asian Market", "우동").menuKey);
  expect(dish(first, "Han's Deli", "순살찜닭").menuKey).toBe(dish(next, "Han's Deli", "순살찜닭").menuKey);
  expect(first.at(-1).menuKey).not.toBe(next.at(-1).menuKey);
});
