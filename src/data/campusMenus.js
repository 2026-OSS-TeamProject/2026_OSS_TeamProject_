const meals = ["아침", "점심", "저녁"];
const studentCafeterias = [
  "든든한동", "든든한동", "든든한동", "H:plate", "Asian Market", "Han's Deli", "따스한동",
];

// 매일 같은 메뉴는 날짜·끼니와 관계없이 한 메뉴로 묶어 리뷰를 계속 쌓는다.
// 값이 null이면 그 식당의 모든 메뉴, 객체면 학교가 쓰는 이름 → 묶을 이름이다.
const fixedMenus = {
  "한동라운지": null,
  "Han's Deli": { "찜닭": "찜닭", "순살찜닭": "찜닭" },
  "Asian Market": { "라면": "라면", "마요덮밥": "마요덮밥" },
  "H:plate": { "등심돈까스": "등심돈까스" },
};
function fixedMenuName(cafeteria, identity) {
  if (!(cafeteria in fixedMenus)) return null;
  const names = fixedMenus[cafeteria];
  // 학교가 같은 메뉴를 날마다 다르게 띄어 써도 한 메뉴로 묶도록 띄어쓰기를 무시한다.
  const compact = identity.replace(/\s/g, "");
  return names ? names[compact] ?? null : compact;
}

// 랭킹은 리뷰를 쓴 시각으로 끼니를 나눈다(한국 시간, 식당 운영 시간 + 식사 후 30분).
const rankingWindows = { 점심: ["11:00", "14:30"], 저녁: ["17:00", "20:30"] };

const menuUrl = "https://smart.handong.edu/api/service/menu";

async function fetchCampusMenus(date, signal) {
  // 서버가 없는 로컬 개발 환경에서도 현재 학교 식단을 볼 수 있다.
  try {
    const response = await fetch(`/api/menus?date=${date}`, { signal, cache: "no-cache" });
    if (response.ok) {
      const { items } = await response.json();
      if (Array.isArray(items)) return items;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
  }

  const response = await fetch(`${menuUrl}?date=${date.replace(/-/g, "")}`, { signal, cache: "no-cache" });
  if (!response.ok) throw new Error("식단 조회 실패");
  return parseCampusMenus(await response.json(), date);
}

function parseCampusMenus({ haksik, moms, hyoam }, date) {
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

function readMenu(entry, id, cafeteria, meal, isTray) {
  const lines = (entry?.menu_kor || "").split(/\r?\n/)
    .map((line) => line.trim().replace(/\\'/g, "'"))
    .filter((line) => line && !/^[-<]?\s*원산지\s*:/.test(line));
  if (!lines.length) return [];

  const facts = { price: menuNumber(entry.price, /원$/), kcal: menuNumber(entry.kcal, /kcal$/i) };
  if (isTray) {
    return [{ id, cafeteria, meal, name: `${meal} 식단`, components: lines, kind: "tray", menuKey: id, ...facts }];
  }

  const sideStart = lines.findIndex(line => line.startsWith("*"));
  const choices = sideStart === -1 ? lines : lines.slice(0, sideStart);
  // 맘스 중·석식의 네 번째 항목은 공통 제공 밥이다.
  const rice = cafeteria === "맘스키친" ? choices.splice(3, 1)[0] : undefined;
  return choices.map((name, index) => {
    const kind = /세트|정식|\bset\b/i.test(name) || cafeteria === "학생식당" ? "set" : "single";
    const identity = name.normalize("NFC").replace(/\s+/g, " ").trim();
    // 날짜별 표시 순서와 별도로, 같은 식당의 같은 단품과 고정 메뉴에만 영구 식별자를 부여한다.
    const fixedName = fixedMenuName(cafeteria, identity);
    const menuKey = JSON.stringify(fixedName ? [cafeteria, fixedName] : kind === "single" ? [cafeteria, identity] : [id, identity]);
    return { id: `${id}-${index}`, cafeteria, meal, name, kind, menuKey, rice, ...(choices.length === 1 ? facts : {}) };
  });
}

function menuNumber(value, unit) {
  const text = String(value ?? "").trim().replace(unit, "").trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null;
  const number = Number(text.replaceAll(",", ""));
  return Number.isFinite(number) && number > 0 ? number : null;
}

module.exports = { meals, studentCafeterias, rankingWindows, schoolMenuUrl: menuUrl, parseCampusMenus, fetchCampusMenus };
