"use client";
// スコア入力の状態と操作。記録は「確定した打席の並び」だけで、盤面は毎回そこから導出する(lib/flick/derive)。
// 打席の編集はその打席だけを置き換え、後の打席は書き換えない(食い違いは既存の検査で要確認として示す)。
import { useMemo, useReducer } from "react";
import type { GameDoc } from "@/lib/types/v2";
import type { Core } from "@/lib/flick/input";
import { ownHalfOf } from "@/lib/flick/game";
import { changeReason, nextGuestId, pidOfMaster, rosterParticipant, type LineupVersion, type OrderEntry } from "@/lib/flick/lineup";
import {
  applyMoves, buildDuring, buildPA, makeDraft, makeDuringDraft, paToDraft,
  type Base, type Board, type Dest, type Draft, type DraftKind, type DraftOpt, type DuringEvent, type Sides,
} from "@/lib/flick/model";
import { boardForPA, nextBoard } from "@/lib/flick/derive";

/** 画面の全体(下敷き＋構造化情報)に、確定前の下書きと編集位置を足したもの */
export interface State extends Core {
  draft: Draft | null;
  editing: number | null; // 編集中の打席の位置(null=新しい打席の入力)
}

type Action =
  | { type: "start"; kind: DraftKind; pos: string | null; opt: DraftOpt }
  | { type: "startDuring"; event: DuringEvent; base: Base | null }
  | { type: "edit"; index: number }
  | { type: "setSequence"; seq: string[] }
  | { type: "setMemo"; memo: string }
  | { type: "moveRunner"; runnerId: string; to: Dest }
  | { type: "cancel" }
  | { type: "endEdit" }
  | { type: "confirm" }
  | { type: "setLineup"; entries: OrderEntry[] }
  | { type: "addRoster"; masterId: string }
  | { type: "addGuest"; name: string }
  | { type: "setHomeAway"; homeAway: "home" | "away" };

/** initial=下敷きに保存済みの構造化情報を重ねた全体。toDocOf=全体から表示・導出用の試合データを組む関数 */
export function useScorebook(initial: Core, toDocOf: (core: Core) => GameDoc) {
  const boardOf = (st: State): Board => {
    const doc = toDocOf(st);
    return st.editing !== null ? boardForPA(doc, st.editing) : nextBoard(doc, st.during);
  };
  const reducer = (st: State, a: Action): State => {
    const board = boardOf(st);
    const sides: Sides = { ownHalf: ownHalfOf(st.homeAway) };
    switch (a.type) {
      case "setLineup": {
        // 試合前=スタメンを直す / 試合中=次の打席の前から有効な版を積む(同じ打席の前の変更は1版にまとめる)
        if (!st.pas.length) return { ...st, lineups: [{ effective_from: st.lineups[0]?.effective_from ?? { inning: 1, half: "top", before_order: null }, entries: a.entries, reason: "start" }] };
        const ef = { inning: board.inning, half: board.half, before_order: board.order };
        const same = (v: LineupVersion) => v.effective_from.inning === ef.inning && v.effective_from.half === ef.half && v.effective_from.before_order === ef.before_order;
        const base = st.lineups.filter((v) => !same(v));
        const prev = base.at(-1)?.entries ?? [];
        return { ...st, lineups: [...base, { effective_from: ef, entries: a.entries, reason: changeReason(prev, a.entries) }] };
      }
      case "addRoster": // 下敷きの試合に既にいる選手は、その参加者をそのまま使う
        return st.participants.some((p) => p.id === pidOfMaster(st.participants, a.masterId)) ? st : { ...st, participants: [...st.participants, rosterParticipant(a.masterId)] };
      case "addGuest": {
        return { ...st, participants: [...st.participants, { id: nextGuestId(st.participants), link: { kind: "guest", name: a.name } }] };
      }
      case "setHomeAway": // 先攻・後攻は、打席を入れる前だけ変えられる(表裏の意味が変わるため)
        return st.pas.length ? st : { ...st, homeAway: a.homeAway };
      case "start":
        return { ...st, draft: makeDraft(board, a.kind, a.pos, a.opt) };
      case "startDuring":
        return st.editing !== null ? st : { ...st, draft: makeDuringDraft(board, a.event, a.base) };
      case "edit": {
        const doc = toDocOf(st);
        return { ...st, editing: a.index, draft: paToDraft(st.pas[a.index], boardForPA(doc, a.index)) };
      }
      case "setSequence":
        return st.draft ? { ...st, draft: { ...st.draft, sequence: a.seq } } : st;
      case "setMemo":
        return st.draft ? { ...st, draft: { ...st.draft, memo: a.memo } } : st;
      case "moveRunner":
        return st.draft ? { ...st, draft: { ...st.draft, moves: st.draft.moves.map((m) => (m.runner_id === a.runnerId ? { ...m, to: a.to } : m)) } } : st;
      case "cancel": // 下書きだけを消す(編集中なら、その打席の結果を選び直せる状態に戻る)
        return { ...st, draft: null };
      case "endEdit":
        return { ...st, draft: null, editing: null };
      case "confirm": {
        const d = st.draft;
        if (!d) return st;
        if (st.editing !== null) {
          const old = st.pas[st.editing];
          // 何も変えずに確定したら、元の記録のままにする(作り直した打席を「直した分」に数えない)
          if (JSON.stringify(d) === JSON.stringify(paToDraft(old, board))) return { ...st, draft: null, editing: null };
          const pa = { ...buildPA(board, sides, d, old.baserunning_during ?? []), id: old.id };
          return { ...st, pas: st.pas.map((p, i) => (i === st.editing ? pa : p)), draft: null, editing: null };
        }
        if (d.kind === "during") {
          const rec = buildDuring(d);
          if (!rec) return { ...st, draft: null };
          const during = [...st.during, rec];
          // 走塁死で3アウト: 打席未完了(INC)で締める(次の回は同じ打者から＝deriveNextPA の扱い)
          if (applyMoves(board, d.moves).outs >= 3) {
            const before = nextBoard(toDocOf(st), []);
            return { ...st, pas: [...st.pas, buildPA(before, sides, null, during)], during: [], draft: null };
          }
          return { ...st, during, draft: null };
        }
        return { ...st, pas: [...st.pas, buildPA(board, sides, d, st.during)], during: [], draft: null };
      }
    }
  };
  const [state, dispatch] = useReducer(reducer, { ...initial, draft: null, editing: null });
  const board = useMemo(() => boardOf(state), [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    state, board,
    start: (kind: DraftKind, pos: string | null, opt: DraftOpt) => dispatch({ type: "start", kind, pos, opt }),
    startDuring: (event: DuringEvent, base: Base | null) => dispatch({ type: "startDuring", event, base }),
    edit: (index: number) => dispatch({ type: "edit", index }),
    setSequence: (seq: string[]) => dispatch({ type: "setSequence", seq }),
    setMemo: (memo: string) => dispatch({ type: "setMemo", memo }),
    moveRunner: (runnerId: string, to: Dest) => dispatch({ type: "moveRunner", runnerId, to }),
    cancel: () => dispatch({ type: "cancel" }),
    endEdit: () => dispatch({ type: "endEdit" }),
    confirm: () => dispatch({ type: "confirm" }),
    setLineup: (entries: OrderEntry[]) => dispatch({ type: "setLineup", entries }),
    addRoster: (masterId: string) => dispatch({ type: "addRoster", masterId }),
    addGuest: (name: string) => dispatch({ type: "addGuest", name }),
    setHomeAway: (homeAway: "home" | "away") => dispatch({ type: "setHomeAway", homeAway }),
  };
}
