"use client";
// 送球の入力。守備位置から指を置いてなぞり、通過した守備位置の順を送球順にする(1つ押して離すだけ=単独処理)。
// 送球順は守備位置間の矢印で描く。なぞっている間は最後の守備位置から指まで点線。
import { useState } from "react";
import { POS_LABEL, POS_XY, type Pt } from "@/lib/flick/geometry";
import { useFieldPct } from "./Field";
import overlay from "./Overlay.module.css";
import s from "./ThrowTrace.module.css";

const HIT = 7; // 守備位置を通過したとみなす距離(%)
const R = 6; // 矢印をボタンの縁から引くための半径(%)

/** 送球の順の矢印(tail=なぞっている途中の指の位置) */
export function Arrows({ seq, tail }: { seq: string[]; tail: Pt | null }) {
  const segs = seq.slice(1).map((to, i) => {
    const [x1, y1] = POS_XY[seq[i]], [x2, y2] = POS_XY[to];
    const d = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / d, uy = (y2 - y1) / d;
    return { x1: x1 + ux * R, y1: y1 + uy * R, x2: x2 - ux * (R + 1), y2: y2 - uy * (R + 1) };
  });
  const last = seq.length ? POS_XY[seq[seq.length - 1]] : null;
  return (
    <svg className={overlay.layer} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <defs>
        <marker id="throw-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#facc15" /></marker>
      </defs>
      {tail && last && <line x1={last[0]} y1={last[1]} x2={tail[0]} y2={tail[1]} stroke="#facc15" strokeWidth={3} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
      {segs.map((g, k) => <line key={k} {...g} stroke="#facc15" strokeWidth={4} vectorEffect="non-scaling-stroke" markerEnd="url(#throw-head)" />)}
    </svg>
  );
}

export function ThrowTrace({ sequence, onChange }: { sequence: string[]; onChange: (seq: string[]) => void }) {
  const toPct = useFieldPct();
  const [trace, setTrace] = useState<{ seq: string[]; at: Pt } | null>(null);
  const shown = trace ? trace.seq : sequence;
  const move = (e: React.PointerEvent) => {
    if (!trace) return;
    const at = toPct(e);
    const hit = Object.keys(POS_XY).find((p) => Math.hypot(POS_XY[p][0] - at[0], POS_XY[p][1] - at[1]) <= HIT);
    setTrace({ seq: hit && hit !== trace.seq[trace.seq.length - 1] ? [...trace.seq, hit] : trace.seq, at });
  };
  return (
    <>
      <Arrows seq={shown} tail={trace?.at ?? null} />
      {Object.keys(POS_XY).map((p) => (
        <span key={p} className={s.slot} style={{ left: `${POS_XY[p][0]}%`, top: `${POS_XY[p][1]}%` }}>
          <button type="button" className={`${s.pos} ${shown.includes(p) ? s.on : ""}`}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setTrace({ seq: [p], at: toPct(e) }); }}
            onPointerMove={move}
            onPointerUp={() => { if (trace) onChange(trace.seq); setTrace(null); }}
            onPointerCancel={() => setTrace(null)}>
            {POS_LABEL[p]}
          </button>
        </span>
      ))}
      <span className={s.hint}>送球：守備位置をなぞる</span>
    </>
  );
}
