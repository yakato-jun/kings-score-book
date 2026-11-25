"use client";
// 守備図の枠(正方形)。中に重ねる部品が使う % 座標系(toPct)を Context で配る。
import { createContext, useContext, useRef, type ReactNode } from "react";
import type { Pt } from "@/lib/flick/geometry";
import s from "./Field.module.css";

const Ctx = createContext<((e: { clientX: number; clientY: number }) => Pt) | null>(null);

/** 画面座標 → 守備図の % 座標 */
export function useFieldPct() {
  const f = useContext(Ctx);
  if (!f) throw new Error("useFieldPct は Field の内側で使ってください");
  return f;
}

export function Field({ highlight, children }: { highlight?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const toPct = (e: { clientX: number; clientY: number }): Pt => {
    const r = ref.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100];
  };
  return (
    <div ref={ref} className={`${s.field} ${highlight ? s.highlight : ""}`}>
      <Ctx.Provider value={toPct}>{children}</Ctx.Provider>
    </div>
  );
}
