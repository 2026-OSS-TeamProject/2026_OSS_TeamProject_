import { fetchCampusMenus } from "./campusMenus";

test("reads the public lounge menus as separate lunch and dinner dishes", async () => {
  const originalFetch = global.fetch;
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({
      haksik: [],
      moms: [],
      hyoam: [
        { menu_kor: "교직원 정식" },
        { menu_kor: "<원산지:게시판참조>\r\n짜장면\r\n홍짬뽕" },
        { menu_kor: "<원산지:게시판참조>\r\n닭강정" },
      ],
    }),
  }));

  try {
    const menus = await fetchCampusMenus("2026-12-03");

    expect(menus.map(({ cafeteria, meal, name }) => [cafeteria, meal, name])).toEqual([
      ["한동라운지", "점심", "짜장면"],
      ["한동라운지", "점심", "홍짬뽕"],
      ["한동라운지", "저녁", "닭강정"],
    ]);
  } finally {
    global.fetch = originalFetch;
  }
});
