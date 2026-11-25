import { describe, it, expect } from "vitest";
import type { BaserunDuring, PlateAppearance } from "../types/v2";
import { paKey, type Core } from "../flick/input";
import { undoLast } from "../flick/undo";

// 「1つ戻す」のうち、画面を開き直したあとでも使える部分(最後に足した記録を1つ取り消す)の単体テスト。

const pa = (o: Partial<PlateAppearance> & Pick<PlateAppearance, "inning" | "half" | "order" | "batter_id" | "result">): PlateAppearance => ({
  complete: true, runs: [], fielding: null, baserunning_during: [], baserunning_after: [], note: null, ...o,
});
const steal = (from: "1" | "2"): BaserunDuring => ({ event: "SB", runners: [{ runner_id: "x", from, to: from === "1" ? "2" : "3" }] } as BaserunDuring);
const core = (pas: PlateAppearance[], during: BaserunDuring[] = []): Core => ({ homeAway: "away", pas, lineups: [], participants: [], during });
const p1 = pa({ inning: 1, half: "top", order: 1, batter_id: "a", result: "H1" });
const p2 = pa({ inning: 1, half: "top", order: 2, batter_id: "b", result: "OUT" });
const none = new Set<string>();

describe("undoLast", () => {
  it("取り消せるものが無ければ null", () => {
    expect(undoLast(core([]), none)).toBeNull();
  });

  it("いまの打席の打席中の出来事があれば、最後の1件だけを取り消す(打席は残す)", () => {
    const r = undoLast(core([p1], [steal("1"), steal("2")]), none)!;
    expect(r.pas).toEqual([p1]);
    expect(r.during).toEqual([steal("1")]);
  });

  it("最後に足した打席を取り消す。その打席に入っていた打席中の出来事は、いまの打席の出来事に戻る", () => {
    const withSteal = { ...p2, baserunning_during: [steal("1")] };
    const r = undoLast(core([p1, withSteal]), none)!;
    expect(r.pas).toEqual([p1]);
    expect(r.during).toEqual([steal("1")]);
  });

  it("走塁死でチェンジになった未完了の打席は、打席を外して、その出来事だけを取り消す", () => {
    const inc = pa({ inning: 1, half: "top", order: 2, batter_id: "b", result: "INC", complete: false, baserunning_during: [steal("1"), steal("2")] });
    const r = undoLast(core([p1, inc]), none)!;
    expect(r.pas).toEqual([p1]);
    expect(r.during).toEqual([steal("1")]);
  });

  it("下敷き(公開版)にある打席は取り消さない", () => {
    expect(undoLast(core([p1, p2]), new Set([paKey(p1), paKey(p2)]))).toBeNull();
    // 下敷きの後ろに足した打席は取り消せる。下敷きの打席は残る
    const r = undoLast(core([p1, p2]), new Set([paKey(p1)]))!;
    expect(r.pas).toEqual([p1]);
  });

  it("続けて戻すと、足した順の逆に1つずつ消えていく", () => {
    let c: Core | null = core([p1, p2], [steal("1")]);
    c = undoLast(c, none); expect(c!.pas.length).toBe(2); expect(c!.during.length).toBe(0);
    c = undoLast(c!, none); expect(c!.pas).toEqual([p1]);
    c = undoLast(c!, none); expect(c!.pas).toEqual([]);
    expect(undoLast(c!, none)).toBeNull();
  });
});
