// 入れた記録(打席・打席中の出来事)を、1件ずつ「結果 ＋ そのあとの状況」で読める形にする。
// 直前の1行・記録の一覧・打席の詳細が、同じ並びを使う。
import type { BaserunDuring, GameDoc, PlateAppearance } from "../types/v2";
import { derivePAStates } from "../ops/gamestate";
import { unresolvedUnclear } from "../ops/validate";
import { applyDuring, applyMoves, paToDraft, type Board, type Draft } from "./model";
import { nextBoard } from "./derive";
import { duringWord, errorWord, resultWord, situationWords } from "./words";

/** 記録1件の指し方: 打席(位置) / 打席中の出来事(pa=その出来事が入っている打席の位置。null=いまの打席、k=何件目) */
export type Sel = { type: "pa"; index: number } | { type: "during"; pa: number | null; k: number };

export interface RecordRow {
  sel: Sel;
  inning: string; // 「2回表」
  who: string; // 打席=「5番 相手5番」/ 出来事=空
  result: string; // 「左二」「盗塁」
  errors: string; // 結果の言葉に添える補足: 結果に出ていない失策(例「捕 悪送球」)と、「その他」の特記。無ければ空
  runs: number; // このプレーで入った点
  situation: string; // そのあとの状況「ノーアウト 二三塁」
  after: Board; // そのあとの盤面
  flagged: boolean; // 要確認(検査が付けた食い違い・入力者の「あとで確認」)
}

const homeCount = (moves: { to: string }[]) => moves.filter((m) => m.to === "home").length;

/** 結果の言葉に出ていない失策の言葉。失策出塁(捕失 など)は、1件目が結果の言葉に出ているので、2件目からを書く */
export function extraErrors(result: string | null, errors: { pos: string; type: string }[]): string {
  return (result === "E" ? errors.slice(1) : errors).map(errorWord).join(" ");
}

/** 「その他」の記録に添える特記(何が起きたかは、特記にしか無い) */
const otherMemo = (other: boolean, memo: string | null | undefined) => (other ? (memo ?? "").trim() : "");

/** doc=検査済みの試合データ(打席の並びは pas と同じ)。during=いまの打席でここまでに起きた出来事 */
export function recordRows(doc: GameDoc, during: BaserunDuring[], nameOf: (id: string) => string, short: (name: string) => string): RecordRow[] {
  const rows: RecordRow[] = [];
  const states = derivePAStates(doc);
  const row = (sel: Sel, inning: string, who: string, result: string, errors: string, runs: number, after: Board, flagged = false) =>
    rows.push({ sel, inning, who, result, errors, runs, situation: situationWords(after.outs, after.runners), after, flagged });
  doc.plate_appearances.forEach((pa: PlateAppearance, i) => {
    const st = states.get(pa)!;
    const inning = `${pa.inning}回${pa.half === "top" ? "表" : "裏"}`;
    let b: Board = {
      inning: pa.inning, half: pa.half, outs: st.outs, order: pa.order, batter: pa.batter_id, slot: pa.batting_slot ?? pa.opponent_slot ?? 0,
      runners: { "1": st.runners.first, "2": st.runners.second, "3": st.runners.third },
    };
    (pa.baserunning_during ?? []).forEach((ev, k) => {
      b = applyDuring(b, ev);
      row({ type: "during", pa: i, k }, inning, "", duringWord(ev.event), otherMemo(ev.event === "OTHER", ev.note), homeCount(ev.runners ?? []), b);
    });
    if (pa.result === "INC") return; // 走塁死でチェンジになった打席: 出来事の行だけを出す
    const d: Draft = paToDraft(pa, b);
    const slot = pa.batting_slot ?? pa.opponent_slot;
    row({ type: "pa", index: i }, inning, `${slot ? `${slot}番 ` : ""}${short(nameOf(pa.batter_id))}`, resultWord(pa),
      [extraErrors(pa.result, d.errors), otherMemo(d.kind === "other", d.memo)].filter(Boolean).join(" "), homeCount(d.moves), applyMoves(b, d.moves), unresolvedUnclear(pa).length > 0);
  });
  const now = nextBoard(doc, []);
  const inning = `${now.inning}回${now.half === "top" ? "表" : "裏"}`;
  let b = now;
  during.forEach((ev, k) => {
    b = applyDuring(b, ev);
    row({ type: "during", pa: null, k }, inning, "", duringWord(ev.event), otherMemo(ev.event === "OTHER", ev.note), homeCount(ev.runners ?? []), b);
  });
  return rows;
}
