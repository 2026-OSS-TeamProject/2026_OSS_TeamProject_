import { useEffect, useState } from "react";
import { fetchCampusMenus } from "./campusMenus";

const seoulDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });

export const campusToday = (date = new Date()) => seoulDate.format(date);
export const dateKey = (date) => date.toISOString().slice(0, 10);
export const shiftDate = (date, days) => new Date(date.getTime() + days * 86400000);

export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && dateKey(date) === value;
}

export function useCampusMenus(date) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();

    fetchCampusMenus(date, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setResult({ date, items });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ date, items: [], error: true });
      });

    return () => controller.abort();
  }, [date]);

  return result?.date === date ? result : null;
}
