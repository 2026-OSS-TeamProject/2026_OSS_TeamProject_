export const diningGuide = "https://www.handong.edu/kor/camplife/life/amenity/cafeteria/";
export const meals = ["아침", "점심", "저녁"];
export const dining = [
  { name: "학생식당", location: "학생회관 1층", hours: ["08:00–09:00", "11:30–14:00", "17:30–19:00"] },
  { name: "맘스키친", location: "학생회관 1층", hours: ["07:30–09:30", "11:30–14:00", "17:00–20:00"] },
  { name: "한동라운지", location: "복지동 3층", hours: [null, "11:00–14:00", "17:30–19:00"] },
];

export const studentCafeterias = [
  "든든한동", "든든한동", "든든한동", "H:plate", "Asian Market", "Han's Deli", "따스한동",
];

const seoulTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function campusMealClock(date) {
  const time = seoulTime.format(date);
  const meal = time < "10:00" ? "아침" : time < "16:00" ? "점심" : "저녁";
  return { time, meal };
}

export function diningHours(cafeteria, meal) {
  const name = studentCafeterias.includes(cafeteria) ? "학생식당" : cafeteria;
  const entry = dining.find((item) => item.name === name);
  return entry?.hours[meals.indexOf(meal)];
}

export function diningStatus(hours, time) {
  if (!hours || !time) return null;
  const [start, end] = hours.split("–");
  if (time < start) return "운영 예정";
  return time < end ? "운영 중" : "운영 종료";
}

const numberFormat = new Intl.NumberFormat("ko-KR");

export function menuFacts(menu) {
  const facts = [];
  if (menu.price) facts.push(`${numberFormat.format(menu.price)}원`);
  if (menu.kcal) facts.push(`${numberFormat.format(menu.kcal)} kcal`);
  return facts.join(" · ");
}
