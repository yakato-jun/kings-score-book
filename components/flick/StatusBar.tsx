"use client";
// 入力画面の上の状況。回・状況(アウト数と塁)・得点・次の打者を、いつも同じ場所に出す(何が起きても動かさない)。
// 状況の書き方は、候補や記録の一覧と同じ(例「ノーアウト 一塁」)。
// 「1つ戻す」は、候補が出ていれば候補を取り消し、そうでなければ確定した記録を1つ前の状態へ戻す。
import { BaseDiamond } from "@/components/BaseDiamond";
import { ownHalfOf } from "@/lib/flick/game";
import { shortName, situationWords } from "@/lib/flick/words";
import { useScorebookCtx } from "./ScorebookContext";
import s from "./StatusBar.module.css";

/** onLineup=「交代」を押したとき(入力画面の上にオーダーを開く) */
export function StatusBar({ onLineup }: { onLineup: () => void }) {
  const { state, board, doc, base, nameOf, undo, canUndo } = useScorebookCtx();
  const own = ownHalfOf(state.homeAway);
  let us = 0, them = 0;
  for (const p of doc.plate_appearances) { const n = p.runs?.length ?? 0; if (p.half === own) us += n; else them += n; }
  // いまの打席でここまでに起きた出来事(暴投など)で入った点も、すぐ得点に出す(打席が終わるまで待たない)
  const now = state.during.reduce((n, ev) => n + (ev.runners ?? []).filter((m) => m.to === "home").length, 0);
  if (board.half === own) us += now; else them += now;
  return (
    <div className={s.bar}>
      <div className={s.row}>
        <span className={s.inning}>{board.inning}回{board.half === "top" ? "表" : "裏"}</span>
        <BaseDiamond first={!!board.runners["1"]} second={!!board.runners["2"]} third={!!board.runners["3"]} outs={board.outs} />
        <span className={s.outs}>{situationWords(board.outs, board.runners)}</span>
        <span className={s.score}>キングス <b>{us}</b> - <b>{them}</b> {shortName(base.game.opponent).slice(0, 6)}</span>
      </div>
      <div className={s.row}>
        <span className={s.batter}>打者　{board.slot ? `${board.slot}番 ` : ""}{nameOf(board.batter)}</span>
        <button type="button" className={s.undo} onClick={onLineup}>交代</button>
        <button type="button" className={s.undo} onClick={undo} disabled={!canUndo}>↶ 1つ戻す</button>
      </div>
    </div>
  );
}
