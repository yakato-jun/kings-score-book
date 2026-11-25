// 「1つ戻す」のうち、画面を開き直したあとでも使える部分: 最後に足した記録を1つ取り消す。
// (開いている間の操作は、操作前の状態を覚えておいて戻す＝components/flick/useScorebook の履歴)
import { paKey, type Core } from "./input";

/**
 * 最後に足した記録を1つ取り消した全体を返す。取り消せるものが無ければ null。
 * 順番: いまの打席でここまでに入れた打席中の出来事 → 最後に足した打席。
 * 下敷き(公開版)にある打席は消さない(baseKeys=下敷きの打席のキー)。
 * 打席を取り消すと、その打席に入っていた打席中の出来事は「いまの打席の出来事」に戻る。
 */
export function undoLast(core: Core, baseKeys: ReadonlySet<string>): Core | null {
  if (core.during.length) return { ...core, during: core.during.slice(0, -1) };
  const last = core.pas.at(-1);
  if (!last || baseKeys.has(paKey(last))) return null;
  const events = last.baserunning_during ?? [];
  // 未完了の打席(INC)は、走塁死でチェンジになった出来事を確定したときにできる＝最後の入力はその出来事
  return { ...core, pas: core.pas.slice(0, -1), during: last.result === "INC" ? events.slice(0, -1) : events };
}
