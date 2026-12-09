import { useEffect, useState } from "react";
import styles from "../pages/CampusHome.module.css";

const fields = [
  ["kcal", "열량", "kcal"],
  ["carbs", "탄수화물", "g"],
  ["protein", "단백질", "g"],
  ["fat", "지방", "g"],
  ["sodium", "나트륨", "mg"],
];
const format = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });

function NutritionValue({ value, unit }) {
  const number = Number(value);
  if (value == null || String(value).trim() === "" || !Number.isFinite(number) || number < 0) {
    return <span aria-label="정보 없음">—</span>;
  }
  return <>{format.format(number)}<small> {unit}</small></>;
}

function DishFacts({ dish, nutrients, error }) {
  if (!nutrients) {
    return <p className={styles.description}>{dish} · {error ? "영양정보를 불러오지 못했어요." : "영양정보가 없어요."}</p>;
  }
  const reference = nutrients.name.replace(/_/g, " ");
  return (
    <div className={styles.nutritionDish}>
      <div className={styles.nutritionLabel}>
        <strong>{dish}</strong>
        {reference !== dish && dish !== "짜장면 (보통)" && <span>참고 품목 · {reference}</span>}
        <span className={styles.nutritionUnit}>{nutrients.servingSize} 기준</span>
      </div>
      <dl className={styles.nutritionValues}>
        {fields.map(([key, label, unit]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd><NutritionValue value={nutrients[key]} unit={unit} /></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function LoungeNutrition({ name }) {
  const [items, setItems] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(`/api/nutrition?lounge=${encodeURIComponent(name)}`, { signal: controller.signal });
      if (!response.ok) throw new Error("영양정보 조회 실패");
      const data = await response.json();
      if (!Array.isArray(data.items)) throw new Error("영양정보 형식 오류");
      if (!controller.signal.aborted) setItems(data.items);
    }
    load().catch(() => {
      if (!controller.signal.aborted) setItems([{ dish: name, error: true }]);
    });
    return () => controller.abort();
  }, [name, attempt]);

  return (
    <section className={styles.nutrition} aria-labelledby="nutrition-title" aria-busy={!items}>
      <h2 id="nutrition-title">영양정보</h2>
      {!items && <p className={styles.description} role="status">영양정보를 불러오는 중이에요.</p>}
      {items?.length === 0 && <p className={styles.description}>이 메뉴의 영양정보가 없어요.</p>}
      {items?.map(item => <DishFacts key={item.dish} {...item} />)}
      {items?.some(item => item.nutrients) && (
        <p className={styles.description}>
          식약처 식품영양성분DB 참고값으로, 실제 제공량과 조리법에 따라 달라질 수 있어요.
          {items.some(item => item.nutrients?.stale) && " 일부 품목은 이전에 저장된 값입니다."}
        </p>
      )}
      {items?.some(item => item.error) && (
        <button className={styles.secondaryButton} type="button" onClick={() => {
          setItems(null);
          setAttempt(value => value + 1);
        }}>다시 시도</button>
      )}
    </section>
  );
}
