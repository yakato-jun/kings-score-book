import { describe, it, expect } from "vitest";
import { aggregateGame, droppedKCause, isDroppedK, outsMade } from "../agg";
import { derivePAStates } from "../ops/gamestate";
import { BATTER } from "../flick/gestures";
import { buildPA, makeDraft, paToDraft, type Board } from "../flick/model";
import { doc, defPA, pa } from "./fixtures";
import type { GameDoc } from "../types/v2";
import { flickNote } from "../flick/note";
import type { Core } from "../flick/input";
import type { OrderEntry } from "../flick/lineup";

// 振り逃げ: 三振の打者が塁に出た打席はアウトに数えない。
// AI集計は振り逃げの印(dropped_third_strike)を書かず「三振、打者は一塁へ」と書くので、記録の形からも振り逃げと判断する。
// 原因(暴投・捕逸)は、打者の移動の理由に書く。暴投での振り逃げは投手の暴投に数える。

describe("振り逃げの判断", () => {
  it("印が無くても、三振の打者が一塁へ進んでいれば振り逃げ。アウトは増えない", () => {
    const p = pa({ batter_id: "P7", result: "K", baserunning_after: [{ runner_id: "P7", from: null, to: "1", reason: "振り逃げ" }] });
    expect(isDroppedK(p)).toBe(true);
    expect(outsMade(p)).toBe(0);
    // AI の書き方(from: "batter")でも同じ
    expect(isDroppedK(pa({ batter_id: "P7", result: "K", baserunning_after: [{ runner_id: null, from: "batter", to: "1" }] as never }))).toBe(true);
  });
  it("打者が塁に進んでいない三振・振り逃げを試みて一塁でアウトの三振は、アウト1", () => {
    expect(outsMade(pa({ result: "K" }))).toBe(1);
    expect(outsMade(pa({ result: "K", dropped_third_strike: true, fielding: { hit_to: null, hit_type: "K", sequence: ["2", "3"], outs: [{ at: "1", type: "force", runner_id: null }], errors: [] } }))).toBe(1);
  });
  it("サンドロッツ戦の形: 1アウトから振り逃げ → 次の打者は1アウト・一塁で迎える", () => {
    const d = doc({ home_away: "home", plate_appearances: [
      pa({ inning: 3, half: "bottom", outs: null, order: 1, batter_id: "P6", result: "OUT", fielding: { hit_to: "4", hit_type: "F", sequence: ["4"], outs: [], errors: [] } }),
      pa({ inning: 3, half: "bottom", outs: null, order: 2, batter_id: "P7", result: "K", baserunning_after: [{ runner_id: "P7", from: null, to: "1", reason: "振り逃げ" }] }),
      pa({ inning: 3, half: "bottom", outs: null, order: 3, batter_id: "P8", result: "H1", baserunning_after: [{ runner_id: "P7", from: "1", to: "3" }] }),
    ] });
    const st = derivePAStates(d);
    const third = d.plate_appearances[2];
    expect(st.get(third)?.outs).toBe(1);
    expect(st.get(third)?.runners.first).toBe("P7");
  });
});

describe("振り逃げの原因(暴投・捕逸)", () => {
  it("打者の移動の理由から読む。暴投は投手の暴投に数え、捕手に三振の刺殺を付けない", () => {
    const wp = defPA({ order: 1, result: "K", baserunning_after: [{ runner_id: "O1", from: null, to: "1", reason: "暴投" }] });
    expect(droppedKCause(wp)).toBe("WP");
    expect(droppedKCause(defPA({ result: "K", baserunning_after: [{ runner_id: "O1", from: null, to: "1", reason: "捕逸" }] }))).toBe("PB");
    expect(droppedKCause(defPA({ result: "K", baserunning_after: [{ runner_id: "O1", from: null, to: "1", reason: "振り逃げ" }] }))).toBe(null);
    const box = aggregateGame(doc({ home_away: "away", plate_appearances: [wp] }));
    const p = box.pitching.find((x) => x.player_id === "PP")!;
    expect([p.k, p.wp, p.outs]).toEqual([1, 1, 0]);
    expect(box.fielding.find((x) => x.player_id === "P2")?.po ?? 0).toBe(0);
  });

  it("フリック: 三振の2段目 右=振り逃げ(暴投) / 左=振り逃げ(捕逸)。原因は打者の移動の理由に書き、開き直しても戻る", () => {
    expect(BATTER.map["up>right"]).toEqual(["K", { droppedK: true, droppedBy: "WP" }]);
    expect(BATTER.map["up>left"]).toEqual(["K", { droppedK: true, droppedBy: "PB" }]);
    const board = { inning: 2, half: "top", order: 3, slot: 3, batter: "o3", outs: 1, runners: { "1": null, "2": null, "3": null } } as Board;
    const sides = { ownHalf: "bottom" as const };
    for (const by of ["WP", "PB"] as const) {
      const d = makeDraft(board, "K", null, { droppedK: true, droppedBy: by });
      const p = buildPA(board, sides, d, []);
      expect(p.dropped_third_strike).toBe(true);
      expect(p.baserunning_after).toEqual([{ runner_id: "o3", from: null, to: "1", reason: by === "WP" ? "暴投" : "捕逸" }]);
      expect(droppedKCause(p)).toBe(by);
      expect(outsMade(p)).toBe(0);
      expect(paToDraft(p, board)).toEqual(d);
    }
  });
});

it("AI集計へのノートには、振り逃げと原因を書く", () => {
  const entries: OrderEntry[] = Array.from({ length: 9 }, (_, i) => ({ player_id: `r-P00${i + 1}`, order: i + 1, position_id: String(i + 1) as OrderEntry["position_id"] }));
  const base: GameDoc = { schema_version: "2.0", game: { id: "g1", date: "2026-11-01", opponent: "相手", league: null, home_away: null }, participants: [], lineup_snapshots: [], plate_appearances: [] };
  const b0 = { inning: 1, half: "top", order: 1, slot: 1, batter: "o1", outs: 0, runners: { "1": null, "2": null, "3": null } } as Board;
  const p = buildPA(b0, { ownHalf: "bottom" }, makeDraft(b0, "K", null, { droppedK: true, droppedBy: "WP" }), []);
  const core: Core = { homeAway: "home", participants: entries.map((e) => ({ id: e.player_id, link: { kind: "roster" as const, player_id: e.player_id.slice(2) } })), lineups: [{ effective_from: { inning: 1, half: "top", before_order: null }, entries, reason: "start" }], during: [], pas: [p] };
  const note = flickNote(base, core, (id) => id);
  expect(note).toContain("三振（振り逃げ）。打者は一塁へ（暴投）");
});

it("AI集計の記録(印なし・三振の打者が一塁へ)をフリックで開くと、振り逃げとして開き、ノートも振り逃げと書く", () => {
  const board = { inning: 3, half: "bottom", order: 2, slot: 7, batter: "m9", outs: 1, runners: { "1": null, "2": null, "3": null } } as Board;
  const ai = pa({ inning: 3, half: "bottom", order: 2, batter_id: "m9", result: "K", baserunning_after: [{ runner_id: "m9", from: null, to: "1", reason: "振り逃げ" }] });
  const d = paToDraft(ai, board);
  expect(d.droppedK).toBe(true);
  expect(d.droppedBy).toBe(null);
  const back = buildPA(board, { ownHalf: "bottom" }, d, []);
  expect(back.dropped_third_strike).toBe(true);
  expect(outsMade(back)).toBe(0);
});
