"use client";
// フリックの起点になるボタン。押すとメニューを出し、結果を def.map で意味に変えて onPick へ渡す。
// 守備図の上に % 座標で置く(位置決めは Field の座標系)。
import type { Dir4, FlickDef } from "@/lib/flick/gestures";
import { useFlick } from "./useFlick";
import { FlickMenu } from "./FlickMenu";
import s from "./FlickChip.module.css";

export type ChipLook = "position" | "batter" | "runner" | "pitch";

/** dim=薄く出す(候補が出ている間の守備位置など。押せるが、主役ではない) / hot=強調(打球が飛んだ守備位置) */
/** face=面に4方向の中身を、その方向の位置に書く(開かなくても中身が分かる)。faceOff=いまは入らない方向(薄く出す) */
export function FlickChip<T>({ x, y, label, look, def, onPick, disabled, dim, hot, face, faceOff }: {
  x: number; y: number; label: string; look: ChipLook;
  def: FlickDef<T>; onPick: (v: T) => void; disabled?: boolean; dim?: boolean; hot?: boolean; face?: boolean; faceOff?: Dir4[];
}) {
  const { handlers, live } = useFlick((r) => { const v = def.map[r]; if (v !== undefined) onPick(v); }, def.branches);
  return (
    <span className={s.slot} style={{ left: `${x}%`, top: `${y}%`, zIndex: live ? 10 : undefined }}>
      <button type="button" className={`${s.chip} ${s[look]} ${face ? s.face : ""} ${dim ? s.dim : ""} ${hot ? s.hot : ""}`} disabled={disabled} aria-label={face ? label : undefined} {...(disabled ? {} : handlers)}>
        {face ? (["up", "left", "right", "down"] as Dir4[]).map((d) => (
          <span key={d} className={`${s[`f_${d}`]} ${faceOff?.includes(d) ? s.off : ""}`}>{def.menu.first[d]}</span>
        )) : label}
      </button>
      <FlickMenu live={live} def={def.menu} title={label} />
    </span>
  );
}
