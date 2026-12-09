/**
 * 投手の勝・敗・セーブ・ホールド(記録員判断 decision)の集計と、防御率の7イニング換算のテスト。
 */
import { describe, it, expect } from "vitest";
import type { GameDoc, Participant, PlateAppearance } from "../types/v2";
import { aggregateGameP, aggregateSeasonP } from "../agg/participants";
import { aggregateGame } from "../agg";
import { era } from "../agg/types";
import { doc, pa, snap, LINEUP } from "./fixtures";

// 参加者ID p1..p9/pp → 選手マスタ P1..P9/PP に link
const NEW_LINEUP: [number | null, string, string][] = LINEUP.map(([o, pos, pid]) => [o, pos, pid === "PP" ? "pp" : "p" + pid.slice(1)]);
const rosterPlayerId = (pid: string) => (pid === "pp" ? "PP" : "P" + pid.slice(1));
const ROSTER_PARTS: Participant[] = NEW_LINEUP.map(([, , pid]) => ({ id: pid, link: { kind: "roster", player_id: rosterPlayerId(pid) } }));

const awayDoc = (id: string, over: Partial<GameDoc> = {}, pas: PlateAppearance[] = [pa({ inning: 1, half: "bottom", order: 1, batter_id: "o1", result: "OUT" })]): GameDoc => {
  const d = doc({ home_away: "away", lineup_snapshots: [snap(NEW_LINEUP)], participants: ROSTER_PARTS, plate_appearances: pas, ...over });
  d.game.id = id;
  return d;
};
const line = (box: { pitching: { player_id: string; w: number; l: number; sv: number; hld: number }[] }, id: string) => {
  const p = box.pitching.find((x) => x.player_id === id)!;
  return { w: p.w, l: p.l, sv: p.sv, hld: p.hld };
};

describe("防御率は7イニング換算", () => {
  it("7回(21アウト)で自責3なら 3.00、3回(9アウト)で自責1なら 7/3", () => {
    const base = { player_id: "X", scope: "own" as const, g: 1, bf: 0, h: 0, hr: 0, k: 0, bb: 0, hbp: 0, r: 0, wp: 0, w: 0, l: 0, sv: 0, hld: 0 };
    expect(era({ ...base, outs: 21, er: 3 })).toBe(3);
    expect(era({ ...base, outs: 9, er: 1 })).toBeCloseTo(7 / 3);
  });
});

describe("勝・敗・S・H の集計", () => {
  it("doc.pitching の判定を投手行に数える(H を含む)。判定の無い投手は全部0", () => {
    const box = aggregateGameP(awayDoc("G1", {
      pitching: [
        { pitcher_id: "pp", earned_runs: 0, decision: "W" },
        { pitcher_id: "p3", earned_runs: 0, decision: "H" },
        { pitcher_id: "p4", earned_runs: 0, decision: "S" },
        { pitcher_id: "p5", earned_runs: 0 },
      ],
    }));
    expect(line(box, "PP")).toEqual({ w: 1, l: 0, sv: 0, hld: 0 });
    expect(line(box, "P3")).toEqual({ w: 0, l: 0, sv: 0, hld: 1 });
    expect(line(box, "P4")).toEqual({ w: 0, l: 0, sv: 1, hld: 0 });
    expect(line(box, "P5")).toEqual({ w: 0, l: 0, sv: 0, hld: 0 });
  });

  it("direct_stats の判定も数える。同じ投手に doc.pitching の判定もあれば doc.pitching を採り、二重に数えない", () => {
    const box = aggregateGameP(awayDoc("G1", {
      direct_stats: [
        { participant_id: "p3", pitching: { outs: 3, decision: "H" }, origin: "manual" },
        { participant_id: "p4", pitching: { outs: 3, decision: "S" }, origin: "manual" },
      ],
      pitching: [{ pitcher_id: "p4", earned_runs: 0, decision: "W" }],
    }));
    expect(line(box, "P3")).toEqual({ w: 0, l: 0, sv: 0, hld: 1 });
    expect(line(box, "P4")).toEqual({ w: 1, l: 0, sv: 0, hld: 0 });
  });

  it("シーズンでは試合をまたいで合算する", () => {
    const s = aggregateSeasonP([
      awayDoc("G1", { pitching: [{ pitcher_id: "pp", earned_runs: 1, decision: "W" }] }),
      awayDoc("G2", { pitching: [{ pitcher_id: "pp", earned_runs: 2, decision: "L" }] }),
      awayDoc("G3", { pitching: [{ pitcher_id: "pp", earned_runs: 0, decision: "W" }, { pitcher_id: "p3", earned_runs: 0, decision: "H" }] }),
    ]);
    expect(line(s, "PP")).toEqual({ w: 2, l: 1, sv: 0, hld: 0 });
    expect(line(s, "P3")).toEqual({ w: 0, l: 0, sv: 0, hld: 1 });
  });

  it("旧エンジン(aggregateGame)も同じ判定を数える(移行検証の0差分を保つ)", () => {
    const d = doc({ home_away: "away", lineup_snapshots: [snap(LINEUP)], plate_appearances: [pa({ inning: 1, half: "bottom", order: 1, batter_id: "o1", result: "OUT" })], pitching: [{ pitcher_id: "PP", earned_runs: 0, decision: "S" }] });
    const p = aggregateGame(d).pitching.find((x) => x.player_id === "PP")!;
    expect({ w: p.w, l: p.l, sv: p.sv, hld: p.hld }).toEqual({ w: 0, l: 0, sv: 1, hld: 0 });
  });
});
