"use client";
// 自軍のオーダー。編集する対象で2つに分ける:
//  スタメン   = 試合開始時のオーダー。試合が始まったあとでも、同じ操作で編集できる(あとの選手交代は残し、入力済みの打席は
//               打順の同じ位置の選手へ付け替える。useScorebook の reviseLineup)。
//  選手交代   = 試合中の変更。現在のオーダーを編集すると、次の打席からの変更として記録に加わる(setLineup)。
//               記録は1件ずつ、その時点のオーダーを開いて編集するか、削除できる。
// オーダーの画面は両方、入力画面の「交代」は選手交代だけを出す。メンバー表の操作は MemberTable。
import { useState } from "react";
import { describeChanges } from "@/lib/flick/lineup";
import type { Half } from "@/lib/types/v2";
import { MemberTable } from "./MemberTable";
import { useScorebookCtx } from "./ScorebookContext";
import s from "./LineupBoard.module.css";

/** いつからの変更か。例「3回表 先頭から」「3回表 3人目の打者から」 */
const whenWord = (ef: { inning: number; half: Half; before_order: number | null }) =>
  `${ef.inning}回${ef.half === "top" ? "表" : "裏"} ${(ef.before_order ?? 1) <= 1 ? "先頭から" : `${ef.before_order}人目の打者から`}`;

/** compact=入力画面の「交代」で出すとき(選手交代だけ) */
export function LineupBoard({ compact = false }: { compact?: boolean }) {
  const { state, board, nameOf, setLineup, reviseLineup, setHomeAway } = useScorebookCtx();
  const started = state.pas.length > 0;
  const [tab, setTab] = useState<"start" | "change">(started ? "change" : "start");
  const [editing, setEditing] = useState<number | null>(null); // 編集している選手交代の記録(版の番号)
  const view = compact ? "change" : started ? tab : "start";
  const lineups = state.lineups;
  const now = { inning: board.inning, half: board.half, before_order: board.order };

  return (
    <div className={s.wrap}>
      {!compact && started && (
        <div className={s.tabs} role="tablist">
          <button type="button" role="tab" aria-selected={view === "start"} className={view === "start" ? s.tabOn : ""} onClick={() => setTab("start")} data-tab="start">スタメン</button>
          <button type="button" role="tab" aria-selected={view === "change"} className={view === "change" ? s.tabOn : ""} onClick={() => setTab("change")} data-tab="change">選手交代</button>
        </div>
      )}

      {view === "start" && (
        <>
          <div className={s.sides}>
            <span>N-KINGS</span>
            {(["away", "home"] as const).map((v) => (
              <button type="button" key={v} className={`${s.side} ${state.homeAway === v ? s.sideOn : ""}`} disabled={started} onClick={() => setHomeAway(v)} data-side={v}>{v === "away" ? "先攻" : "後攻"}</button>
            ))}
          </div>
          <h3 className={s.h}>スタメン</h3>
          <MemberTable entries={lineups[0]?.entries ?? []} onChange={(es) => (started ? reviseLineup(0, es) : setLineup(es))} />
        </>
      )}

      {view === "change" && (
        <>
          <h3 className={s.h}>現在のオーダー<small>{whenWord(now)}</small></h3>
          <MemberTable entries={lineups.at(-1)?.entries ?? []} onChange={setLineup} />

          <h3 className={s.h}>交代の記録</h3>
          {lineups.length <= 1 && <p className={s.none}>なし</p>}
          <ol className={s.changes}>
            {lineups.slice(1).map((v, k) => {
              const i = k + 1;
              return (
                <li key={i}>
                  <div className={s.change}>
                    <div className={s.what}>
                      <b>{whenWord(v.effective_from)}</b>
                      {describeChanges(lineups[i - 1].entries, v.entries, nameOf).map((t, j) => <span key={j}>{t}</span>)}
                    </div>
                    <button type="button" className={editing === i ? s.actOn : ""} onClick={() => setEditing(editing === i ? null : i)} data-act="edit">編集</button>
                    <button type="button" onClick={() => { setEditing(null); reviseLineup(i, null); }} data-act="delete">削除</button>
                  </div>
                  {editing === i && (
                    <div className={s.editing}>
                      <p className={s.sub}>{whenWord(v.effective_from)} のオーダー</p>
                      <MemberTable entries={v.entries} onChange={(es) => reviseLineup(i, es)} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
