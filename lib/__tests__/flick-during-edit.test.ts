import { describe, it, expect } from "vitest";
import type { BaserunDuring, PlateAppearance } from "../types/v2";
import { applyDuring, buildDuring, duringToDraft, withDuring, type Board } from "../flick/model";

// 確定済みの打席中の出来事(捕逸・盗塁など)を直すための部品の単体テスト。

const board = (runners: Partial<Board["runners"]>): Board => ({
  inning: 1, half: "bottom", order: 2, slot: 2, batter: "b2", outs: 0,
  runners: { "1": null, "2": null, "3": null, ...runners },
});
const pb = (from: string, to: string, id = "r1"): BaserunDuring => ({ event: "PB", trigger_base: null, runners: [{ runner_id: id, from, to }], note: null });

describe("打席中の出来事の修正", () => {
  it("記録済みの出来事を下書きに戻すと、盤面の走者に記録の行き先が入る。直して確定すれば新しい記録になる", () => {
    const before = board({ "1": "r1" });
    const d = duringToDraft(pb("1", "2"), before);
    expect(d.event).toBe("PB");
    expect(d.moves).toEqual([{ runner_id: "r1", from: "1", to: "2" }]);
    // 行き先を三塁に直す(捕逸で一塁から一気に三塁へ)
    const fixed = buildDuring({ ...d, moves: d.moves.map((m) => ({ ...m, to: "3" as const })) })!;
    expect(fixed.runners).toEqual([{ runner_id: "r1", from: "1", to: "3" }]);
    expect(applyDuring(before, fixed).runners).toEqual({ "1": null, "2": null, "3": "r1" });
  });

  it("記録に無い走者は「そのまま」で並ぶ(動かせば、その走者の移動も記録に加わる)", () => {
    const d = duringToDraft(pb("2", "3", "r2"), board({ "1": "r1", "2": "r2" }));
    expect(d.moves).toEqual([{ runner_id: "r1", from: "1", to: "stay" }, { runner_id: "r2", from: "2", to: "3" }]);
  });

  it("誰も動かない内容にすると、記録は作られない(＝その出来事は消える)", () => {
    const d = duringToDraft(pb("1", "2"), board({ "1": "r1" }));
    expect(buildDuring({ ...d, moves: d.moves.map((m) => ({ ...m, to: "stay" as const })) })).toBeNull();
  });

  it("出来事を差し替えた打席は、得点を導出し直す。結果と打席後の走者の動きは変えない", () => {
    const pa: PlateAppearance = {
      inning: 1, half: "bottom", order: 2, batter_id: "b2", result: "OUT", complete: true, runs: [],
      fielding: { hit_to: "6", hit_type: "G", sequence: ["6", "3"], outs: [], errors: [] },
      baserunning_during: [pb("2", "3")], baserunning_after: [], note: null,
    };
    // 捕逸で二塁走者が三塁まで → 本塁まで還った、に直す
    const events = [pb("2", "home")];
    const after = events.reduce(applyDuring, board({ "2": "r1" }));
    const next = withDuring(pa, events, after);
    expect(next.baserunning_during).toEqual(events);
    expect(next.runs.map((r) => r.runner_id)).toEqual(["r1"]);
    expect(next.runs[0].rbi).toBe(false); // 捕逸での生還に打点は付かない
    expect(next.result).toBe("OUT");
    expect(next.baserunning_after).toEqual([]);
  });
});
