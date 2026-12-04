const meals = ["아침", "점심", "저녁"];
const studentCafeterias = [
  "든든한동", "든든한동", "든든한동", "H:plate", "Asian Market", "Han's Deli", "따스한동",
];

const schoolMenuUrl = "https://smart.handong.edu/api/service/menu";

function parseCampusMenus({ haksik, moms, hyoam }, date) {
  if (!Array.isArray(haksik) || !Array.isArray(moms)) throw new Error("식단 응답 형식 오류");
  return [
    ...haksik.flatMap((entry, i) => readMenu(entry, date, `haksik-${i}`,
      studentCafeterias[i] || "학생식당", meals[i], i < 3 ? "tray" : "choices")),
    ...moms.flatMap((entry, i) => readMenu(entry, date, `moms-${i}`,
      "맘스키친", meals[i], i === 0 ? "tray" : "moms")),
    ...[1, 2].flatMap((i) => readMenu(hyoam?.[i], date, `hyoam-${i}`,
      "한동라운지", meals[i], "choices")),
  ];
}

function readMenu(entry, date, slot, cafeteria, meal, type) {
  const lines = (entry?.menu_kor || "").split(/\r?\n/)
    .map((line) => line.trim().replace(/\\'/g, "'"))
    .filter((line) => line && !/^[<-]?\s*원산지\s*:/.test(line));
  if (!lines.length) return [];
  const id = `${date}-${slot}`;
  const facts = { price: menuNumber(entry.price, /원$/), kcal: menuNumber(entry.kcal, /kcal$/i) };
  if (type === "tray") {
    return [{ id, cafeteria, meal, name: `${meal} 식단`, components: lines, kind: "tray", menuKey: id, ...facts }];
  }

  const sideStart = lines.findIndex(line => line.startsWith("*"));
  const choices = sideStart === -1 ? lines : lines.slice(0, sideStart);
  // 맘스 중·석식의 네 번째 항목은 공통 제공 밥이다.
  const rice = type === "moms" ? choices.splice(3, 1)[0] : undefined;
  return choices.map((name, index) => {
    const kind = /세트|정식|\bset\b/i.test(name) || cafeteria === "학생식당" ? "set" : "single";
    const identity = name.normalize("NFC").replace(/\s+/g, " ").trim();
    // 날짜별 표시 순서와 별도로, 같은 식당의 같은 단품에만 영구 식별자를 부여한다.
    const menuKey = JSON.stringify(kind === "single" ? [cafeteria, identity] : [id, identity]);
    return { id: `${id}-${index}`, cafeteria, meal, name, kind, menuKey, rice, ...(choices.length === 1 ? facts : {}) };
  });
}

function menuNumber(value, unit) {
  const text = String(value ?? "").trim().replace(unit, "").trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null;
  const number = Number(text.replaceAll(",", ""));
  return Number.isFinite(number) && number > 0 ? number : null;
}

module.exports = { meals, studentCafeterias, schoolMenuUrl, parseCampusMenus };
