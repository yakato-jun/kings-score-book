import { describe, it, expect } from "vitest";
import { pa } from "./fixtures";
import { applyChanges, describeChanges, diffLineup, playerRemap, remapPA, reviseLineups, versionAt, type LineupVersion, type OrderEntry } from "../flick/lineup";
import type { PositionId } from "../types/v2";

// オーダーの版の書き換え: スタメンは試合が始まったあとでも編集でき、過去の選手交代は1件ずつ編集・削除できる。
// 書き換えた版より後の選手交代は残り、入力済みの打席は、打順の同じ位置にいる選手へ付け替わる。

const e = (id: string, order: number | null, pos: string | null): OrderEntry => ({ player_id: id, order, position_id: pos as PositionId });
const start: OrderEntry[] = [e("a", 1, "2"), e("b", 2, "7"), e("c", 3, "4"), e("d", 4, "6")];
const v0: LineupVersion = { effective_from: { inning: 1, half: "top", before_order: null }, entries: start, reason: "start" };
// 3回裏の先頭から、3番 c に代わって x(守備は同じ二塁)
const subbed: OrderEntry[] = [e("a", 1, "2"), e("b", 2, "7"), e("x", 3, "4"), e("d", 4, "6")];
const v1: LineupVersion = { effective_from: { inning: 3, half: "bottom", before_order: 1 }, entries: subbed, reason: "substitution" };
const name = (id: string) => id.toUpperCase();

describe("版の変更の取り出しと、かけ直し", () => {
  it("同じ打順に入った選手は、退いた選手との交代。守備位置の入れ替えは守備変更2件", () => {
    expect(diffLineup(start, subbed)).toEqual([{ kind: "sub", out: "c", in: "x", position_id: "4" }]);
    const swapped = [e("a", 1, "7"), e("b", 2, "2"), e("c", 3, "4"), e("d", 4, "6")];
    expect(diffLineup(start, swapped)).toEqual([{ kind: "pos", player_id: "a", position_id: "7" }, { kind: "pos", player_id: "b", position_id: "2" }]);
    expect(applyChanges(start, diffLineup(start, swapped))).toEqual(swapped);
  });
  it("変更を文にする", () => {
    expect(describeChanges(start, subbed, name)).toEqual(["選手交代　3番 C → X（二）"]);
    expect(describeChanges(start, [e("a", 1, "7"), e("b", 2, "2"), e("c", 3, "4"), e("d", 4, "6")], name)).toEqual(["守備変更　A 捕 → 左", "守備変更　B 左 → 捕"]);
    expect(describeChanges(start, [e("b", 1, "7"), e("a", 2, "2"), e("c", 3, "4"), e("d", 4, "6")], name)).toEqual(["打順変更　1番 B、2番 A、3番 C、4番 D"]);
  });
});

describe("スタメンの編集(試合が始まったあと)", () => {
  // 1番と2番が逆だった
  const fixed = [e("b", 1, "7"), e("a", 2, "2"), e("c", 3, "4"), e("d", 4, "6")];
  const after = reviseLineups([v0, v1], 0, fixed);
  it("スタメンが書き換わり、あとの選手交代はそのまま残る", () => {
    expect(after[0].entries).toEqual(fixed);
    expect(after[1].effective_from).toEqual(v1.effective_from);
    expect(after[1].entries).toEqual([e("b", 1, "7"), e("a", 2, "2"), e("x", 3, "4"), e("d", 4, "6")]);
  });
  it("入力済みの打席は、打順の同じ位置の選手へ付け替わる(打者・走者・得点者)", () => {
    const p = pa({ inning: 1, half: "bottom", order: 2, batter_id: "b", result: "H1",
      baserunning_after: [{ runner_id: "a", from: "1", to: "home" }], runs: [{ runner_id: "a", rbi: true, earned: true, cause: "hit" }] } as never);
    const m = playerRemap([v0, v1], after, p);
    expect([...m]).toEqual([["a", "b"], ["b", "a"]]);
    const q = remapPA(p, m);
    expect(q.batter_id).toBe("a");
    expect(q.baserunning_after).toEqual([{ runner_id: "b", from: "1", to: "home" }]);
    expect(q.runs.map((r) => r.runner_id)).toEqual(["b"]);
  });
  it("スタメンの選手を入れ替えても、その選手が出ていない交代は残る。退く選手がいなくなった交代は消える", () => {
    // 4番が d ではなく y だった → 3番の交代(c→x)は残る
    const r1 = reviseLineups([v0, v1], 0, [e("a", 1, "2"), e("b", 2, "7"), e("c", 3, "4"), e("y", 4, "6")]);
    expect(r1[1].entries.map((x) => x.player_id)).toEqual(["a", "b", "x", "y"]);
    // 3番が c ではなく z だった → 「c に代わって x」は成り立たないので消える
    const r2 = reviseLineups([v0, v1], 0, [e("a", 1, "2"), e("b", 2, "7"), e("z", 3, "4"), e("d", 4, "6")]);
    expect(r2).toHaveLength(1);
  });
});

describe("選手交代の記録の編集・削除", () => {
  it("削除すると、その時点からあとの打席は、交代前の選手へ戻る", () => {
    const after = reviseLineups([v0, v1], 1, null);
    expect(after).toEqual([v0]);
    const at = { inning: 3, half: "bottom" as const, order: 2 };
    expect(versionAt([v0, v1], at)).toBe(v1);
    expect([...playerRemap([v0, v1], after, at)]).toEqual([["x", "c"]]);
    // 交代より前の打席は変わらない
    expect(playerRemap([v0, v1], after, { inning: 2, half: "bottom", order: 1 }).size).toBe(0);
  });
  it("編集すると、その版だけが変わる(交代で入る選手を x から w に)", () => {
    const after = reviseLineups([v0, v1], 1, [e("a", 1, "2"), e("b", 2, "7"), e("w", 3, "4"), e("d", 4, "6")]);
    expect(after[0]).toBe(v0);
    expect(after[1].entries[2].player_id).toBe("w");
    expect(after[1].reason).toBe("substitution");
  });
  it("スタメンは削除できない", () => {
    expect(reviseLineups([v0, v1], 0, null)).toEqual([v0, v1]);
  });
});
