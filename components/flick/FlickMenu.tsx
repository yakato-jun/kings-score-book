"use client";
// 押している間だけ出るフリックメニュー。中心は常に押したボタンの中心(ずらさない)。
// 1段目は上下左右の4項目、1段目をロックして分岐がある場合は同じ中心のまま分岐の4項目に入れ替える。
// 親の zoom の影響を受けないよう body 直下に position:fixed で出す。
import { useLayoutEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { CANCEL, type FlickLive } from "./useFlick";
import type { Dir4, FlickMenuDef } from "@/lib/flick/gestures";
import s from "./FlickMenu.module.css";

const DIRS: Dir4[] = ["up", "down", "left", "right"];

export function FlickMenu({ live, def, anchor }: { live: FlickLive | null; def: FlickMenuDef; anchor: RefObject<HTMLElement | null> }) {
  const [c, setC] = useState<{ x: number; y: number } | null>(null);
  const pressed = live !== null;
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!pressed || !a) { setC(null); return; }
    const r = a.getBoundingClientRect();
    setC({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }, [pressed, anchor]);

  if (!live || !c) return null;
  const branch = live.primary ? def.branches?.[live.primary] : undefined;
  const items = branch ?? def.first;
  // ハイライト: 分岐中は2段目の方向、1段目ロック後(分岐なし)はその方向
  const cancel = live.current === "cancel";
  const [p, sub] = live.current === "tap" || cancel ? [null, null] : (live.current.split(">") as [Dir4, Dir4]);
  const on = (d: Dir4) => (branch ? sub === d : p === d);
  return createPortal(
    <div className={`${s.wrap} ${cancel ? s.cancel : ""}`} style={{ left: c.x, top: c.y }} aria-hidden>
      <span className={s.bound} style={{ width: CANCEL * 2, height: CANCEL * 2 }} />
      {DIRS.map((d) => items[d] && (
        <span key={d} className={`${s.fm} ${s[`fm_${d}`]} ${on(d) ? s.fmOn : ""}`}>{items[d]}</span>
      ))}
    </div>,
    document.body,
  );
}
