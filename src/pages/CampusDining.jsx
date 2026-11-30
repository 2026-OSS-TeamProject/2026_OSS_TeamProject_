import { LuArrowUpRight } from "react-icons/lu";
import { dining, diningGuide } from "../data/campusDining";
import styles from "./CampusHome.module.css";

export default function CampusDining() {
  return (
    <main className={styles.subpage}>
      <div className={styles.container}>
        <h1>식당 안내</h1>
        <p className={styles.description}>학기 중 운영시간이에요. 방학과 공휴일에는 시간이 달라질 수 있어요.</p>
        <div className={styles.tableWrap}>
          <table>
            <thead><tr><th scope="col">식당</th><th scope="col">위치</th><th scope="col">아침</th><th scope="col">점심</th><th scope="col">저녁</th></tr></thead>
            <tbody>
              {dining.map(({ name, location, hours }) => (
                <tr key={name}><th scope="row">{name}</th><td>{location}</td>{hours.map((hour) => <td key={hour}>{hour ?? "—"}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <a className={styles.textLink} href={diningGuide}>한동대학교 공식 식당 안내 <LuArrowUpRight aria-hidden="true" /></a>
      </div>
    </main>
  );
}
