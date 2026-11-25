"use client";
// 入力の状態と操作。記録は「打席の並び」と「いまの打席でここまでに起きた出来事」だけで、盤面は毎回そこから導出する(lib/flick/derive)。
//
// 入力は「候補 → 補正 → 確定」の順に進む。フリックすると、既定の動き(走者の進塁など)を入れた候補(pending)ができる。
// 候補は記録にまだ入っていない。見たプレーと違うところを直し、「確定」で記録に入る。
// 前の記録を直すときも同じ: その記録を候補として開き、直して「確定」する(確定するまで記録は変わらない)。
// 打席を直しても、後の打席は書き換えない(食い違いは既存の検査が要確認として示す)。
import { useMemo, useReducer } from "react";
import type { BaserunDuring, GameDoc } from "@/lib/types/v2";
import { type Core } from "@/lib/flick/input";
import { undoLast } from "@/lib/flick/undo";
import { ownHalfOf } from "@/lib/flick/game";
import { changeReason, pidOfMaster, playerRemap, remapPA, reviseLineups, rosterParticipant, type LineupVersion, type OrderEntry } from "@/lib/flick/lineup";
import {
  applyMoves, buildDuring, buildPA, duringToDraft, makeDraft, makeDuringDraft, paToDraft, withDuring,
  type Base, type Board, type Dest, type Draft, type DraftKind, type DraftOpt, type DuringEvent, type Sides,
} from "@/lib/flick/model";
import { boardForPA, boardForPAEvent, nextBoard } from "@/lib/flick/derive";
import type { Sel } from "@/lib/flick/records";

export type { Sel };
/** 候補の行き先: 新しい記録 / すでにある記録(直している) */
export type Target = { type: "new" } | Sel;
/** 候補。draft=直せる形の中身、target=確定したときに入る先 */
export interface Pending { draft: Draft; target: Target }

/** 画面の全体(下敷き＋構造化情報)に、候補を足したもの */
export interface State extends Core {
  pending: Pending | null;
  history: Core[]; // 「1つ戻す」用: 確定の直前の全体(この画面を開いている間だけ。保存しない)
}

const HISTORY_MAX = 100;
const coreOf = (st: State): Core => ({ homeAway: st.homeAway, pas: st.pas, lineups: st.lineups, participants: st.participants, during: st.during });
/** 記録を変える操作の直前の状態を履歴に積む */
const remember = (st: State): Core[] => [...st.history.slice(-(HISTORY_MAX - 1)), coreOf(st)];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type Action =
  | { type: "enter"; kind: DraftKind; pos: string | null; opt: DraftOpt }
  | { type: "enterDuring"; event: DuringEvent; base: Base | null }
  | { type: "open"; sel: Sel }
  | { type: "cancel" }
  | { type: "confirm" }
  | { type: "edit"; change: (d: Draft) => Draft }
  | { type: "removeDuring" }
  | { type: "undo" }
  | { type: "setLineup"; entries: OrderEntry[] }
  | { type: "reviseLineup"; index: number; entries: OrderEntry[] | null }
  | { type: "addRoster"; masterId: string }
  | { type: "setHomeAway"; homeAway: "home" | "away" };

/**
 * initial=下敷きに保存済みの構造化情報を重ねた全体。toDocOf=全体から表示・導出用の試合データを組む関数。
 * baseKeys=下敷き(公開版)の打席のキー(「1つ戻す」で下敷きの打席を消さないため)
 */
export function useScorebook(initial: Core, toDocOf: (core: Core) => GameDoc, baseKeys: ReadonlySet<string>) {
  /** 次に入れる打席の盤面 */
  const boardOf = (st: Core): Board => nextBoard(toDocOf(st), st.during);
  const eventsOf = (st: Core, pa: number | null): BaserunDuring[] => (pa === null ? st.during : st.pas[pa]?.baserunning_during ?? []);
  /** その記録の直前の盤面(打席=その打席の打席中の出来事のあと / 出来事=その出来事の前)。新しい記録は、次に入れる打席の盤面 */
  const beforeOf = (st: Core, t: Target): Board => {
    if (t.type === "new") return boardOf(st);
    const doc = toDocOf(st);
    if (t.type === "pa") return boardForPA(doc, t.index);
    return t.pa === null ? nextBoard(doc, st.during.slice(0, t.k)) : boardForPAEvent(doc, t.pa, t.k);
  };
  /** 記録を、直せる形(下書き)にしたもの。未完了の打席・存在しない記録は null */
  const draftOf = (st: Core, sel: Sel): Draft | null => {
    if (sel.type === "pa") {
      const pa = st.pas[sel.index];
      return !pa || pa.result === "INC" ? null : paToDraft(pa, beforeOf(st, sel));
    }
    const ev = eventsOf(st, sel.pa)[sel.k];
    return ev ? duringToDraft(ev, beforeOf(st, sel)) : null;
  };

  const reducer = (st: State, a: Action): State => {
    const sides: Sides = { ownHalf: ownHalfOf(st.homeAway) };
    /** 打席中の出来事の並びを差し替える(打席に入っている分なら、その打席の得点を導出し直す) */
    const withEvents = (pa: number | null, events: BaserunDuring[]): State => {
      if (pa === null) return { ...st, pending: null, history: remember(st), during: events };
      const swapped = st.pas.map((p, j) => (j === pa ? { ...p, baserunning_during: events } : p));
      const after = boardForPA(toDocOf({ ...st, pas: swapped }), pa);
      return { ...st, pending: null, history: remember(st), pas: swapped.map((p, j) => (j === pa ? withDuring(p, events, after) : p)) };
    };

    switch (a.type) {
      case "enter": {
        // 候補が出ている間のフリックは、その候補の結果を入れ直す(入る先は変えない。特記・あとで確認は残す)
        const p = st.pending;
        if (p && p.target.type === "during") return st; // 出来事を直している間は、打席を入れない
        const target: Target = p ? p.target : { type: "new" };
        const d = makeDraft(beforeOf(st, target), a.kind, a.pos, a.opt);
        const keep = p && p.draft.kind !== "during" ? { memo: p.draft.memo, unclear: p.draft.unclear } : {};
        return { ...st, pending: { draft: { ...d, ...keep }, target } };
      }
      case "enterDuring": {
        if (st.pending) return st;
        return { ...st, pending: { draft: makeDuringDraft(boardOf(st), a.event, a.base), target: { type: "new" } } };
      }
      case "open": {
        const d = draftOf(st, a.sel);
        return d ? { ...st, pending: { draft: d, target: a.sel } } : st;
      }
      case "cancel":
        return st.pending ? { ...st, pending: null } : st;
      case "edit":
        return st.pending ? { ...st, pending: { ...st.pending, draft: a.change(st.pending.draft) } } : st;
      case "confirm": {
        if (!st.pending) return st;
        const { draft: d, target: t } = st.pending;
        if (t.type === "new") {
          const b = boardOf(st);
          if (d.kind !== "during") return { ...st, pending: null, history: remember(st), pas: [...st.pas, buildPA(b, sides, d, st.during)], during: [] };
          const rec = buildDuring(d);
          if (!rec) return { ...st, pending: null }; // 誰も動かない出来事は、記録しない
          const during = [...st.during, rec];
          // 走塁死で3アウト: 打席未完了(INC)で締める(次の回は同じ打者から＝deriveNextPA の扱い)
          if (applyMoves(b, d.moves).outs >= 3) {
            const before = nextBoard(toDocOf(st), []);
            return { ...st, pending: null, history: remember(st), pas: [...st.pas, buildPA(before, sides, null, during)], during: [] };
          }
          return { ...st, pending: null, history: remember(st), during };
        }
        // すでにある記録: 中身が変わっていなければ、何もしない
        if (same(draftOf(st, t), d)) return { ...st, pending: null };
        if (t.type === "pa") {
          const old = st.pas[t.index];
          if (!old) return { ...st, pending: null };
          const pa = { ...buildPA(beforeOf(st, t), sides, d, old.baserunning_during ?? []), id: old.id };
          return { ...st, pending: null, history: remember(st), pas: st.pas.map((p, j) => (j === t.index ? pa : p)) };
        }
        // 打席中の出来事。誰も動かない内容にしたら、その出来事は消す
        const rec = buildDuring(d);
        const events = eventsOf(st, t.pa);
        return withEvents(t.pa, rec ? events.map((e, j) => (j === t.k ? rec : e)) : events.filter((_, j) => j !== t.k));
      }
      case "removeDuring": {
        const t = st.pending?.target;
        if (t?.type !== "during") return st;
        return withEvents(t.pa, eventsOf(st, t.pa).filter((_, j) => j !== t.k));
      }
      case "undo": {
        // 候補が出ていれば、候補を取り消す。そうでなければ、確定した記録を1つ前の状態へ戻す
        // (履歴が無い＝開き直したあとなら、最後に足した記録を1つ取り消す)
        if (st.pending) return { ...st, pending: null };
        const prev = st.history.at(-1) ?? undoLast(st, baseKeys);
        return prev ? { ...st, ...prev, history: st.history.slice(0, -1) } : st;
      }
      case "setLineup": {
        // 試合前=スタメンを直す / 試合中=次の打席の前から有効な版を積む(同じ打席の前の変更は1版にまとめる)
        if (!st.pas.length) return { ...st, history: remember(st), lineups: [{ effective_from: st.lineups[0]?.effective_from ?? { inning: 1, half: "top", before_order: null }, entries: a.entries, reason: "start" }] };
        const board = boardOf(st);
        const ef = { inning: board.inning, half: board.half, before_order: board.order };
        const sameEf = (v: LineupVersion) => v.effective_from.inning === ef.inning && v.effective_from.half === ef.half && v.effective_from.before_order === ef.before_order;
        const base = st.lineups.filter((v) => !sameEf(v));
        const prev = base.at(-1)?.entries ?? [];
        return { ...st, history: remember(st), lineups: [...base, { effective_from: ef, entries: a.entries, reason: changeReason(prev, a.entries) }] };
      }
      case "reviseLineup": {
        // 版の書き換え(スタメンの編集・過去の選手交代の編集と削除)。あとの版はかけ直し、入力済みの自軍の打席は、
        // 打順の同じ位置にいる選手へ付け替える(打席は「打順の何番目が打ったか」で入れているため)
        const lineups = reviseLineups(st.lineups, a.index, a.entries);
        if (lineups === st.lineups) return st;
        const own = ownHalfOf(st.homeAway);
        const pas = st.pas.map((pa) => (pa.half === own ? remapPA(pa, playerRemap(st.lineups, lineups, pa)) : pa));
        return { ...st, history: remember(st), lineups, pas };
      }
      case "addRoster": // 下敷きの試合に既にいる選手は、その参加者をそのまま使う
        return st.participants.some((p) => p.id === pidOfMaster(st.participants, a.masterId)) ? st : { ...st, participants: [...st.participants, rosterParticipant(a.masterId)] };
      case "setHomeAway": // 先攻・後攻は、打席を入れる前だけ変えられる(表裏の意味が変わるため)
        return st.pas.length || st.homeAway === a.homeAway ? st : { ...st, history: remember(st), homeAway: a.homeAway };
    }
  };

  const [state, dispatch] = useReducer(reducer, { ...initial, pending: null, history: [] });
  const board = useMemo(() => boardOf(state), [state]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 候補の直前の盤面(候補が無ければ null) */
  const pendingBefore = useMemo(() => (state.pending ? beforeOf(state, state.pending.target) : null), [state]); // eslint-disable-line react-hooks/exhaustive-deps
  const canUndo = !!state.pending || state.history.length > 0 || undoLast(state, baseKeys) !== null;
  const edit = (change: (d: Draft) => Draft) => dispatch({ type: "edit", change });
  return {
    state, board, pending: state.pending, pendingBefore, canUndo,
    /** 記録1件の、直せる形の中身と、その直前の盤面(記録の詳細を見せる用)。未完了の打席は draft が null */
    recordOf: (sel: Sel): { draft: Draft | null; before: Board } => ({ draft: draftOf(state, sel), before: beforeOf(state, sel) }),
    enter: (kind: DraftKind, pos: string | null, opt: DraftOpt) => dispatch({ type: "enter", kind, pos, opt }),
    enterDuring: (event: DuringEvent, base: Base | null) => dispatch({ type: "enterDuring", event, base }),
    /** すでにある記録を、候補として開く(直して確定する) */
    open: (sel: Sel) => dispatch({ type: "open", sel }),
    cancel: () => dispatch({ type: "cancel" }),
    confirm: () => dispatch({ type: "confirm" }),
    setMove: (runnerId: string, to: Dest) => edit((d) => ({ ...d, moves: d.moves.map((m) => (m.runner_id === runnerId ? { ...m, to } : m)) })),
    setSequence: (seq: string[]) => edit((d) => ({ ...d, sequence: seq })),
    setMemo: (memo: string) => edit((d) => ({ ...d, memo })),
    toggleUnclear: () => edit((d) => ({ ...d, unclear: !d.unclear })),
    /** 失策を1件足す(1プレーに、いくつでも足せる)。悪送球のときだけ、あとから種類を変える */
    addError: (pos: string) => edit((d) => ({ ...d, errors: [...d.errors, { pos, type: "fielding" }] })),
    setError: (index: number, patch: { pos?: string; type?: string }) => edit((d) => ({ ...d, errors: d.errors.map((e, j) => (j === index ? { ...e, ...patch } : e)) })),
    removeError: (index: number) => edit((d) => ({ ...d, errors: d.errors.filter((_, j) => j !== index) })),
    /** 直している打席中の出来事を、記録から消す */
    removeDuring: () => dispatch({ type: "removeDuring" }),
    undo: () => dispatch({ type: "undo" }),
    setLineup: (entries: OrderEntry[]) => dispatch({ type: "setLineup", entries }),
    /** オーダーの版を書き換える(index 0=スタメン。entries=null でその選手交代を消す) */
    reviseLineup: (index: number, entries: OrderEntry[] | null) => dispatch({ type: "reviseLineup", index, entries }),
    addRoster: (masterId: string) => dispatch({ type: "addRoster", masterId }),
    setHomeAway: (homeAway: "home" | "away") => dispatch({ type: "setHomeAway", homeAway }),
  };
}
