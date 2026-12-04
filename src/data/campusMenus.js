import { parseCampusMenus, schoolMenuUrl } from "./campusMenuFormat";

export async function fetchCampusMenus(date, signal) {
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

  const response = await fetch(`${schoolMenuUrl}?date=${date.replace(/-/g, "")}`, { signal, cache: "no-cache" });
  if (!response.ok) throw new Error("식단 조회 실패");
  return parseCampusMenus(await response.json(), date);
}
