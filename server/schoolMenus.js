const { schoolMenuUrl, parseCampusMenus } = require("../src/data/campusMenuFormat");

function validDay(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}

const seoulDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });

async function schoolMenus(date) {
  const response = await fetch(schoolMenuUrl + "?date=" + date.replaceAll("-", ""), { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("School menu request failed");
  const raw = await response.json();
  // 누락된 식당은 휴무와 다르다. 불완전한 응답으로 기존 저장분을 지우지 않는다.
  if (![raw?.haksik, raw?.moms, raw?.hyoam].every(Array.isArray)) throw new Error("Incomplete school response");
  return parseCampusMenus(raw, date);
}

module.exports = { validDay, seoulDay, schoolMenus };
