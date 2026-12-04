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
