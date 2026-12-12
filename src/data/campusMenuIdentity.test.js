import { parseCampusMenus } from "./campusMenus";

test("stores a tray per meal, rice as a meal detail and only reuses single dishes", () => {
  const lunch = { menu_kor: "참치김치볶음\n쌀밥\n미역국" };
  const choices = { menu_kor: "김치찌개\n우동\n돈까스\n현미밥\n* 오늘의 반찬\n- 김치" };
  const source = {
    haksik: [null, lunch, lunch, { menu_kor: "돈까스 세트" }, { menu_kor: "우동" }, { menu_kor: "순살찜닭" }],
    moms: [null, choices],
  };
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
  expect(dish(first, "H:plate", "돈까스 세트").menuKey).not.toBe(dish(next, "H:plate", "돈까스 세트").menuKey);
});

test("keeps one menu for fixed menus across days and meals", () => {
  const lounge = { menu_kor: "홍짬뽕\n세트A(짜장+홍짬뽕+탕수육)" };
  const source = (deli) => ({
    haksik: [null, null, null, { menu_kor: "등심돈까스\n치킨까스" }, { menu_kor: "라면\n찜닭" }, { menu_kor: deli }],
    moms: [],
    hyoam: [null, lounge, lounge],
  });
  const first = parseCampusMenus(source("찜닭"), "2026-12-03");
  const next = parseCampusMenus(source("순살찜닭"), "2026-12-04");
  const key = (menus, cafe, name, meal) => menus.find(m => m.cafeteria === cafe && m.name === name && (!meal || m.meal === meal)).menuKey;
  const set = "세트A(짜장+홍짬뽕+탕수육)";
  expect(key(first, "한동라운지", set, "점심")).toBe(key(next, "한동라운지", set, "저녁"));
  expect(key(next, "Han's Deli", "순살찜닭")).toBe(key(first, "Han's Deli", "찜닭"));
  expect(key(first, "Asian Market", "라면")).toBe(key(next, "Asian Market", "라면"));
  expect(key(first, "H:plate", "등심돈까스")).toBe(key(next, "H:plate", "등심돈까스"));
  expect(key(first, "Asian Market", "찜닭")).not.toBe(key(first, "Han's Deli", "찜닭"));
});

test("ignores spacing in lounge menu names", () => {
  const source = (text) => ({ haksik: [], moms: [], hyoam: [null, { menu_kor: text }] });
  const first = parseCampusMenus(source("홍짬뽕"), "2026-12-03")[0];
  const next = parseCampusMenus(source("홍 짬뽕"), "2026-12-04")[0];
  expect(next.name).toBe("홍 짬뽕");
  expect(next.menuKey).toBe(first.menuKey);
  expect(first.menuKey).toBe(JSON.stringify(["한동라운지", "홍짬뽕"]));
});
