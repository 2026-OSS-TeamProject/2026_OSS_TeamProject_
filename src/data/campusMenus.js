import { meals, studentCafeterias } from "./campusDining";

const menuUrl = "https://smart.handong.edu/api/service/menu";

export async function fetchCampusMenus(date, signal) {
  const response = await fetch(`${menuUrl}?date=${date.replace(/-/g, "")}`, { signal });
  if (!response.ok) throw new Error("식단 조회 실패");

  const { haksik, moms, hyoam } = await response.json();
  if (!Array.isArray(haksik) || !Array.isArray(moms)) throw new Error("식단 응답 형식 오류");

  return [
    ...haksik.flatMap((entry, index) => {
      // API 응답에는 코너 이름이 없어 학생식당 배열의 순서로 구분한다.
      const cafeteria = studentCafeterias[index] || "학생식당";
      return readMenu(entry, `${date}-haksik-${index}`, cafeteria, meals[index], index < 3);
    }),
    ...moms.flatMap((entry, index) =>
      readMenu(entry, `${date}-moms-${index}`, "맘스키친", meals[index], index === 0)
    ),
    // 한동라운지 일반 식단은 API 배열의 두 번째(점심), 세 번째(저녁) 항목에 있다.
    ...(Array.isArray(hyoam) ? hyoam.slice(1, 3) : []).flatMap((entry, index) =>
      readMenu(entry, `${date}-hyoam-${index + 1}`, "한동라운지", meals[index + 1], false)
    ),
  ];
}

function readMenu(entry, id, cafeteria, meal, isSet) {
  const lines = (entry?.menu_kor || "").split(/\r?\n/)
    .map((line) => line.trim().replace(/\\'/g, "'"))
    .filter((line) => line && !/^[-<]?\s*원산지\s*:/.test(line));
  if (!lines.length) return [];

  const facts = { price: menuNumber(entry.price, /원$/), kcal: menuNumber(entry.kcal, /kcal$/i) };
  if (isSet) {
    let name = lines.shift();
    if (lines[0]?.startsWith("&")) name += " " + lines.shift();
    return [{ id, cafeteria, meal, name, sides: lines.join(" · "), ...facts }];
  }

  const sidesIndex = lines.findIndex((line) => line.startsWith("*"));
  const dishes = sidesIndex === -1 ? lines : lines.slice(0, sidesIndex);
  return dishes.map((name, index) => ({
    id: `${id}-${index}`, cafeteria, meal, name, ...(dishes.length === 1 ? facts : {}),
  }));
}

function menuNumber(value, unit) {
  const text = String(value ?? "").trim().replace(unit, "").trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null;
  const number = Number(text.replaceAll(",", ""));
  return Number.isFinite(number) && number > 0 ? number : null;
}
