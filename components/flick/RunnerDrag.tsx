"use client";
// 確定前の走者(打者含む)のラベル。ドラッグして落とした位置で行き先を変える:
// 塁の近く=その塁(本塁=生還) / 元の塁=そのまま / ダイヤモンドの外=アウト / 内側の何もない所=変更なし。
import { useState } from "react";
import { BASE_XY, type Pt } from "@/lib/flick/geometry";
import type { Base, Dest, Move } from "@/lib/flick/model";
import { useFieldPct } from "./Field";
import s from "./RunnerDrag.module.css";

const SNAP = 12; // 塁に吸着する距離(%)

function dropDest([x, y]: Pt, from: Base | null): Dest | null {
  for (const b of ["1", "2", "3", "H"] as const) {
    const [bx, by] = BASE_XY[b];
    if (Math.hypot(x - bx, y - by) <= SNAP) {
      if (b === "H") return from === null ? null : "home";
      return b === from ? "stay" : b;
    }
  }
  // ダイヤモンド(菱形)の内外
  const cx = 50, cy = (BASE_XY.H[1] + BASE_XY["2"][1]) / 2;
  const rx = BASE_XY["1"][0] - cx, ry = BASE_XY.H[1] - cy;
  return Math.abs(x - cx) / rx + Math.abs(y - cy) / ry <= 1 ? null : "out";
}

export function RunnerDrag({ moves, nameOf, onMove }: { moves: Move[]; nameOf: (id: string) => string; onMove: (runnerId: string, to: Dest) => void }) {
  const toPct = useFieldPct();
  const [drag, setDrag] = useState<{ id: string; at: Pt } | null>(null);
  return (
    <>
      {moves.map((m) => {
        const home = m.from ? BASE_XY[m.from] : BASE_XY.H;
        const d = drag?.id === m.runner_id ? drag : null;
        const [x, y] = d ? d.at : home;
        return (
          <span key={m.runner_id} className={`${s.chip} ${m.from === null ? s.batter : ""} ${d ? s.dragging : ""}`}
            style={{ left: `${x}%`, top: `${y}%` }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ id: m.runner_id, at: toPct(e) }); }}
            onPointerMove={(e) => { if (d) setDrag({ id: m.runner_id, at: toPct(e) }); }}
            onPointerUp={(e) => {
              if (!d) return;
              setDrag(null);
              const to = dropDest(toPct(e), m.from);
              if (to) onMove(m.runner_id, to);
            }}
            onPointerCancel={() => setDrag(null)}>
            {nameOf(m.runner_id)}
          </span>
        );
      })}
    </>
  );
}
