import { describe, it, expect } from "vitest";
import { buildPA, makeDraft, paToDraft, type Board, type Draft } from "../flick/model";

// フリック入力の犠牲フライ: 「飛球＋塁上の走者を本塁へ」と入れた打席を、凡打(OUT)でなく犠飛(SF)として記録する。

const board = (o: Partial<Board> = {}): Board => ({
  inning: 1, half: "bottom", order: 2, slot: 2, batter: "b2", outs: 0,
  runners: { "1": null, "2": null, "3": "r3" }, ...o,
} as Board);
const sides = { ownHalf: "bottom" as const };
/** 飛球の下書きで、三塁走者の行き先だけを変える */
const fly = (b: Board, to: "home" | "out" | "stay", opt = {}): Draft => {
  const d = makeDraft(b, "fly", "8", opt);
  return { ...d, moves: d.moves.map((m) => (m.from === "3" ? { ...m, to } : m)) };
};

describe("犠牲フライ", () => {
  it("無死三塁の中飛で三塁走者が生還 → 犠飛。打者アウトは1つ、得点1", () => {
    const pa = buildPA(board(), sides, fly(board(), "home"), []);
    expect(pa.result).toBe("SF");
    expect(pa.fielding?.hit_to).toBe("8");
    expect(pa.fielding?.outs).toEqual([{ at: "8", type: "catch", runner_id: null }]);
    expect(pa.baserunning_after).toEqual([{ runner_id: "r3", from: "3", to: "home" }]);
    expect(pa.runs.length).toBe(1);
  });

  it("一死でも犠飛。二死では犠飛にしない(3アウト目で得点は入らない)", () => {
    expect(buildPA(board({ outs: 1 }), sides, fly(board({ outs: 1 }), "home"), []).result).toBe("SF");
    expect(buildPA(board({ outs: 2 }), sides, fly(board({ outs: 2 }), "home"), []).result).toBe("OUT");
  });

  it("走者が動かない・本塁でアウトの飛球は、凡打のまま", () => {
    expect(buildPA(board(), sides, fly(board(), "stay"), []).result).toBe("OUT");
    const out = buildPA(board(), sides, fly(board(), "out"), []);
    expect(out.result).toBe("OUT");
    expect(out.runs.length).toBe(0);
  });

  it("ライナー・ファウルフライでも、走者が生還すれば犠飛", () => {
    expect(buildPA(board(), sides, fly(board(), "home", { liner: true }), []).result).toBe("SF");
    expect(buildPA(board(), sides, fly(board(), "home", { foul: true }), []).result).toBe("SF");
  });

  it("ゴロで走者が生還しても、犠飛にはしない", () => {
    const d = makeDraft(board(), "ground", "6");
    const pa = buildPA(board(), sides, { ...d, moves: d.moves.map((m) => (m.from === "3" ? { ...m, to: "home" as const } : m)) }, []);
    expect(pa.result).toBe("OUT");
  });

  it("犠飛の打席を編集で開くと「飛球＋走者生還」になり、そのまま確定すれば同じ犠飛に戻る", () => {
    const d0 = fly(board(), "home");
    const pa = buildPA(board(), sides, d0, []);
    const d1 = paToDraft(pa, board());
    expect(d1).toEqual(d0);
    expect(buildPA(board(), sides, d1, [])).toEqual(pa);
  });
});
