// 盤面の導出。打席の並び(GameDoc)だけが記録で、盤面(回・アウト・走者・打者)は既存の導出関数で毎回求める。
import type { BaserunDuring, GameDoc, Half, Runners } from "../types/v2";
import { deriveNextPA, derivePAStates } from "../ops/gamestate";
import { applyDuring, type Board } from "./model";

const fromRunners = (r: Runners): Board["runners"] => ({ "1": r.first, "2": r.second, "3": r.third });

/** 次に入力する打席の盤面(この打席でここまでに起きた打席中イベント during を適用済み) */
export function nextBoard(doc: GameDoc, during: BaserunDuring[]): Board {
  const last = doc.plate_appearances.at(-1);
  let inning = last?.inning ?? 1;
  let half: Half = last?.half ?? "top";
  let n = deriveNextPA(doc, inning, half);
  if (last && n.outs >= 3) {
    if (half === "top") half = "bottom"; else { half = "top"; inning++; }
    n = deriveNextPA(doc, inning, half);
  }
  const board: Board = {
    inning, half, outs: n.outs, runners: fromRunners(n.runners), order: n.order,
    batter: n.batter_id ?? "?", slot: n.batting_slot ?? n.opponent_slot ?? 0,
  };
  return during.reduce(applyDuring, board);
}

/** 記録済みの index 番目の打席を編集するときの盤面(その打席の打席中イベント適用後) */
export function boardForPA(doc: GameDoc, index: number): Board {
  return boardForPAEvent(doc, index, Infinity);
}

/** 記録済みの index 番目の打席の、打席中イベントを先頭から count 件だけ適用した盤面(count 件目の出来事の直前) */
export function boardForPAEvent(doc: GameDoc, index: number, count: number): Board {
  const pa = doc.plate_appearances[index];
  const st = derivePAStates(doc).get(pa)!;
  const board: Board = {
    inning: pa.inning, half: pa.half, outs: st.outs, runners: fromRunners(st.runners), order: pa.order,
    batter: pa.batter_id, slot: pa.batting_slot ?? pa.opponent_slot ?? 0,
  };
  return (pa.baserunning_during ?? []).slice(0, count).reduce(applyDuring, board);
}
