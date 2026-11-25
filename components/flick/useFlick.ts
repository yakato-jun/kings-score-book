"use client";
// 2段階のフリック判定。
// 1段目: 指を置いた点から LOCK 以上動いた最初の方向(上下左右)をロックする。以後ほかの1段目には戻らない。
// 2段目: ロックした方向に分岐があれば、同じ中心(指を置いた点)から見た今の指の方向で分岐を選ぶ。
//        中心から近いうちはロックした方向そのもの(既定)とみなす。
// 結果は "right>up" のように「1段目>2段目」で返す(分岐なしは "down>down" のように同じ方向)。タップは "tap"。
// 中心から CANCEL より外(メニューの外側)で離すと "cancel"。内側へ戻せば選択に戻る。
import { useRef, useState } from "react";

import type { Dir4 } from "@/lib/flick/gestures";

export type { Dir4 };
export type FlickResult = "tap" | "cancel" | `${Dir4}>${Dir4}`;

const LOCK = 28; // 1段目をロックする距離
const NEAR = 20; // 2段目で既定とみなす中心からの距離
export const CANCEL = 190; // これより外はキャンセル(メニュー項目の外側)

const dirOf = (dx: number, dy: number): Dir4 =>
  Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? "up" : "down") : dx < 0 ? "left" : "right";

export interface FlickLive { primary: Dir4 | null; current: FlickResult }

/** branches: 2段目の分岐を持つ1段目の方向 */
export function useFlick(onGesture: (r: FlickResult) => void, branches: Dir4[] = []) {
  const st = useRef<{ x: number; y: number; primary: Dir4 | null } | null>(null);
  const [live, setLive] = useState<FlickLive | null>(null); // null=押していない

  const evaluate = (x: number, y: number): FlickLive => {
    const s = st.current!;
    const dx = x - s.x, dy = y - s.y;
    const dist = Math.hypot(dx, dy);
    if (!s.primary && dist >= LOCK) s.primary = dirOf(dx, dy);
    const p = s.primary;
    if (dist > CANCEL) return { primary: p, current: "cancel" };
    if (!p) return { primary: null, current: "tap" };
    if (!branches.includes(p) || dist < NEAR) return { primary: p, current: `${p}>${p}` };
    return { primary: p, current: `${p}>${dirOf(dx, dy)}` };
  };

  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      (e.target as Element).setPointerCapture?.(e.pointerId);
      st.current = { x: e.clientX, y: e.clientY, primary: null };
      setLive({ primary: null, current: "tap" });
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (st.current) setLive(evaluate(e.clientX, e.clientY));
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (!st.current) return;
      const r = evaluate(e.clientX, e.clientY);
      st.current = null;
      setLive(null);
      onGesture(r.current);
    },
    onPointerCancel: () => { st.current = null; setLive(null); },
  };
  return { handlers, live };
}
