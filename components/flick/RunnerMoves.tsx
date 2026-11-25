// 確定前の走者の動き。今いる塁(打者は本塁)から行き先まで塁をたどる矢印。アウトは点線と ×。
// 打者が走らずにアウト(三振・飛球)のときは本塁に × だけ出す。
import { BASE_XY, type Pt } from "@/lib/flick/geometry";
import type { Base, Move } from "@/lib/flick/model";
import s from "./Overlay.module.css";

const PATH: (Base | "H")[] = ["H", "1", "2", "3", "H"];
const pt = (i: number): Pt => BASE_XY[PATH[i]];

export function RunnerMoves({ moves, batterOutAtHome }: { moves: Move[]; batterOutAtHome: boolean }) {
  const lines: { pts: Pt[]; out: boolean; batter: boolean; key: string }[] = [];
  const xs: Pt[] = [];
  for (const m of moves) {
    if (m.to === "stay") continue;
    const from = m.from === null ? 0 : Number(m.from);
    if (m.to === "out" && m.from === null && batterOutAtHome) { xs.push(pt(0)); continue; }
    const to = m.to === "out" ? from + 1 : m.to === "home" ? 4 : Number(m.to);
    if (to <= from) continue;
    lines.push({ pts: Array.from({ length: to - from + 1 }, (_, k) => pt(from + k)), out: m.to === "out", batter: m.from === null, key: m.runner_id });
    if (m.to === "out") xs.push(pt(to));
  }
  return (
    <svg className={s.layer} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <defs>
        <marker id="run-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#fff" /></marker>
        <marker id="run-head-b" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#38bdf8" /></marker>
      </defs>
      {lines.map((l) => {
        // 終点を塁の手前で止めて矢じりを見せる
        const [a, b] = [l.pts[l.pts.length - 2], l.pts[l.pts.length - 1]];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const end: Pt = [b[0] - ((b[0] - a[0]) / d) * 3, b[1] - ((b[1] - a[1]) / d) * 3];
        return (
          <polyline key={l.key} points={[...l.pts.slice(0, -1), end].map((p) => p.join(",")).join(" ")} fill="none"
            stroke={l.batter ? "#38bdf8" : "#fff"} strokeWidth={4} strokeDasharray={l.out ? "6 4" : undefined}
            vectorEffect="non-scaling-stroke" markerEnd={`url(#${l.batter ? "run-head-b" : "run-head"})`} />
        );
      })}
      {xs.map(([x, y], i) => (
        <text key={i} x={x} y={y - 4} textAnchor="middle" fontSize={9} fontWeight={900} fill="#dc2626" stroke="#fff" strokeWidth={0.6}>×</text>
      ))}
    </svg>
  );
}
