// 記録を、利用者がそのまま読める言葉にする。書き方は野球の速報と同じ「結果 ＋ そのあとの状況(アウト数と塁)」に統一する
// (例「左二　ノーアウト 二三塁」「犠打　1アウト 二塁」)。入力の候補・直前の1行・記録の一覧・打席の詳細で、同じ関数を使う。
import type { PlateAppearance } from "../types/v2";
import { paResultLabel } from "../lineup";
import { droppedKCause, isDroppedK } from "../agg";
import { DURING_LABEL, type Base, type Draft, type DuringEvent } from "./model";
import { POS_LABEL } from "./geometry";

/** 塁の言葉 */
export const BASE_WORD: Record<string, string> = { "1": "一塁", "2": "二塁", "3": "三塁" };
/** 行き先の言葉(今いる塁にとどまる場合は、その塁の名前で言う) */
export const DEST_WORD: Record<string, string> = { ...BASE_WORD, home: "生還", out: "アウト" };

/** 表示用の短い名前(姓)。「相手3番」のような名前はそのまま */
export const shortName = (name: string) => name.split(/[\s　]/)[0] || name;

const OUTS_WORD = ["ノーアウト", "1アウト", "2アウト"];

/** 塁の状況。例「一塁」「二三塁」「満塁」「ランナーなし」 */
export function basesWord(runners: Record<Base, string | null>): string {
  const on = (["1", "2", "3"] as Base[]).filter((b) => runners[b]).map((b) => "一二三"[Number(b) - 1]);
  return on.length === 0 ? "ランナーなし" : on.length === 3 ? "満塁" : `${on.join("")}塁`;
}

/** 状況(アウト数と塁)。例「ノーアウト 二三塁」。3アウトは「3アウト チェンジ」 */
export function situationWords(outs: number, runners: Record<Base, string | null>): string {
  return outs >= 3 ? "3アウト チェンジ" : `${OUTS_WORD[outs]} ${basesWord(runners)}`;
}

/** 打席の結果の言葉(例「右安」「遊ゴロ」「犠飛」「振り逃げ（暴投）」)。未完了の打席は「打席未完了」 */
export function resultWord(pa: PlateAppearance): string {
  if (pa.result === "INC") return "打席未完了";
  if (isDroppedK(pa)) { const c = droppedKCause(pa); return `振り逃げ${c ? `（${c === "WP" ? "暴投" : "捕逸"}）` : ""}`; }
  return paResultLabel(pa).text;
}

/** 送球の失策か(悪送球)。区別するのはこれだけで、それ以外の失策は種類を分けない(過去の記録の「送球エラー」なども送球として読む) */
export const isThrowError = (type: string) => type === "throwing" || /送球/.test(type);
/** 失策1件の言葉。速報と同じ言い方で、送球の失策は「捕 悪送球」、それ以外は「三 失策」 */
export function errorWord(e: { pos: string; type: string }): string {
  return `${POS_LABEL[String(e.pos)] ?? e.pos} ${isThrowError(e.type) ? "悪送球" : "失策"}`;
}

/** 打席中の出来事の言葉(例「盗塁」) */
export const duringWord = (event: string) => DURING_LABEL[event as DuringEvent] ?? event;

/** 送球の順の言葉。例「投-捕-三」 */
export const throwsWord = (seq: string[]) => seq.map((p) => POS_LABEL[p] ?? p).join("-");

/** 下書きのうち、打球の処理を言う補足(送球の順)。例「送球 遊-一」。送球が無ければ空 */
export function throwsNote(d: Draft): string {
  return d.kind !== "during" && d.sequence.length > 1 ? `送球 ${throwsWord(d.sequence)}` : "";
}
