"use client";
// フリックの起点になるボタン。押すとメニューを出し、結果を def.map で意味に変えて onPick へ渡す。
// 守備図の上に % 座標で置く(位置決めは Field の座標系)。
import { useRef } from "react";
import type { FlickDef } from "@/lib/flick/gestures";
import { useFlick } from "./useFlick";
import { FlickMenu } from "./FlickMenu";
import s from "./FlickChip.module.css";

export type ChipLook = "position" | "batter" | "runner" | "pitch";

export function FlickChip<T>({ x, y, label, look, def, onPick, disabled }: {
  x: number; y: number; label: string; look: ChipLook;
  def: FlickDef<T>; onPick: (v: T) => void; disabled?: boolean;
}) {
  const { handlers, live } = useFlick((r) => { const v = def.map[r]; if (v !== undefined) onPick(v); }, def.branches);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <span className={s.slot} style={{ left: `${x}%`, top: `${y}%`, zIndex: live ? 10 : undefined }}>
      <button ref={btn} type="button" className={`${s.chip} ${s[look]}`} disabled={disabled} {...(disabled ? {} : handlers)}>{label}</button>
      <FlickMenu live={live} def={def.menu} anchor={btn} />
    </span>
  );
}
