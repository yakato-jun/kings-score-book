"use client";
// 1つのプレーの絵(守備図の中身)。走者を「プレーのあとの塁」に置き、送球の順を矢印で出す。
// 生還した走者は本塁の右、アウトになった走者は本塁の左に、名前の札で出す。
// onRunner を渡すと、走者・札が押せる(押した走者の行き先を直す)。渡さなければ見るだけの絵。
// positions=守備位置も描く(見るだけの絵のとき。入力画面では、押せる守備位置を別に重ねる)。
import { BASE_XY, POS_LABEL, POS_XY } from "@/lib/flick/geometry";
import { applyMoves, destChoices, type Base, type Board, type Draft, type Move } from "@/lib/flick/model";
import { Diamond } from "./Diamond";
import { Arrows } from "./ThrowTrace";
import s from "./PlayPicture.module.css";

export function PlayPicture({ before, draft, nameOf, focusId, onRunner, positions }: {
  before: Board; draft: Draft; nameOf: (id: string) => string;
  focusId?: string | null; onRunner?: (id: string) => void; positions?: boolean;
}) {
  const after = applyMoves(before, draft.moves);
  const seq = draft.kind !== "during" && draft.sequence.length > 1 ? draft.sequence : [];
  const baseOf = (m: Move): Base | null => (m.to === "stay" ? m.from : m.to === "1" || m.to === "2" || m.to === "3" ? m.to : null);
  // 直せる人だけを出す(三振の打者など、行き先を選ぶ余地が無い人の札は出さない)
  const can = (m: Move) => destChoices(draft, m).length > 0;
  const scored = draft.moves.filter((m) => m.to === "home");
  const outs = draft.moves.filter((m) => m.to === "out" && can(m));
  const chip = (m: Move, cls: string, label: string, x: number, y: number) => {
    const style = { left: `${x}%`, top: `${y}%` };
    const c = `${s.chip} ${cls} ${focusId === m.runner_id ? s.focus : ""}`;
    return onRunner && can(m)
      ? <button type="button" key={m.runner_id} className={c} style={style} onClick={() => onRunner(m.runner_id)}>{label}</button>
      : <span key={m.runner_id} className={c} style={style}>{label}</span>;
  };
  return (
    <>
      <Diamond runners={after.runners} />
      {positions && Object.keys(POS_XY).map((p) => (
        <span key={p} className={`${s.pos} ${draft.hitTo === p ? s.hot : ""}`} style={{ left: `${POS_XY[p][0]}%`, top: `${POS_XY[p][1]}%` }}>{POS_LABEL[p]}</span>
      ))}
      {seq.length > 0 && <Arrows seq={seq} tail={null} />}
      {draft.moves.map((m) => { const b = baseOf(m); return b && chip(m, s.runner, nameOf(m.runner_id), BASE_XY[b][0], BASE_XY[b][1] + 5); })}
      {scored.map((m, i) => chip(m, s.scored, `生還 ${nameOf(m.runner_id)}`, 78, 78 - i * 6.5))}
      {outs.map((m, i) => chip(m, s.out, `アウト ${nameOf(m.runner_id)}`, 22, 78 - i * 6.5))}
    </>
  );
}
