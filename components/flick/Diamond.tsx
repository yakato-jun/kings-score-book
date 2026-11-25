// 守備図の内野(ダイヤモンド)と塁。走者がいる塁は色を変える。
import { BASE_XY } from "@/lib/flick/geometry";
import type { Base } from "@/lib/flick/model";
import s from "./Diamond.module.css";

export function Diamond({ runners }: { runners: Record<Base, string | null> }) {
  const pt = (b: Base | "H") => BASE_XY[b].join(",");
  return (
    <>
      <svg className={s.svg} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <polygon points={`${pt("H")} ${pt("1")} ${pt("2")} ${pt("3")}`} fill="#c2a878" stroke="#fff" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
      </svg>
      {(["1", "2", "3"] as Base[]).map((b) => (
        <span key={b} className={`${s.base} ${runners[b] ? s.on : ""}`} style={{ left: `${BASE_XY[b][0]}%`, top: `${BASE_XY[b][1]}%` }} />
      ))}
      <span className={s.home} style={{ left: `${BASE_XY.H[0]}%`, top: `${BASE_XY.H[1]}%` }} />
    </>
  );
}
