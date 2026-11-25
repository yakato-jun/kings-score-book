import { describe, it, expect } from "vitest";
import type { GameDoc } from "../types/v2";
import { paResultLabel } from "../lineup";
import { flickNote } from "../flick/note";
import type { Core } from "../flick/input";
import type { OrderEntry } from "../flick/lineup";
import { outsMade } from "../agg";
import { BATTER, PITCH } from "../flick/gestures";
import { applyMoves, buildDuring, buildPA, duringToDraft, makeDraft, makeDuringDraft, paToDraft, OTHER_NOTE, type Board, type Dest, type Draft } from "../flick/model";

// フリック入力の「その他」: 打撃妨害・守備妨害・走塁妨害など、決まった種類に入らないプレーの入れ物。
// 種類は決めつけず、打者・走者の行き先と特記で表す(表示もAIへのノートも「その他」と書く)。

const board = (o: Partial<Board> = {}): Board => ({
  inning: 2, half: "top", order: 4, slot: 2, batter: "o2", outs: 1,
  runners: { "1": "r1", "2": null, "3": null }, ...o,
} as Board);
const sides = { ownHalf: "bottom" as const };
const move = (d: Draft, from: string | null, to: Dest): Draft => ({ ...d, moves: d.moves.map((m) => (m.from === from ? { ...m, to } : m)) });

describe("打者の「その他」", () => {
  it("候補は、打者が一塁へ出て、押し出される走者が進む。表示は「その他」", () => {
    const d = { ...makeDraft(board(), "other"), memo: "打撃妨害" };
    const after = applyMoves(board(), d.moves);
    expect(after.runners).toEqual({ "1": "o2", "2": "r1", "3": null });
    expect(after.outs).toBe(1);
    const pa = buildPA(board(), sides, d, []);
    expect(pa.note).toBe(OTHER_NOTE);
    expect(paResultLabel(pa).text).toBe("その他");
    expect(outsMade(pa)).toBe(0);
    expect(pa.annotations).toEqual([{ type: "other", detail: "打撃妨害", source: "manual" }]);
  });

  it("打者をアウトに直すと、アウトが1つ増える(守備妨害で打者アウト など)。走者は動かした先のまま", () => {
    const d = move(move(makeDraft(board(), "other"), null, "out"), "1", "stay");
    const pa = buildPA(board(), sides, d, []);
    expect(paResultLabel(pa).text).toBe("その他");
    expect(outsMade(pa)).toBe(1);
    expect(applyMoves(board(), d.moves)).toMatchObject({ outs: 2, runners: { "1": "r1", "2": null, "3": null } });
  });

  it("「その他→打者アウト」の候補は、打者がアウトで走者は動かない。「打者出塁」の候補を打者アウトに直したものと同じ記録になる", () => {
    const d = makeDraft(board(), "other", null, { out: true });
    expect(applyMoves(board(), d.moves)).toMatchObject({ outs: 2, runners: { "1": "r1", "2": null, "3": null } });
    const fixed = move(move(makeDraft(board(), "other"), null, "out"), "1", "stay");
    expect(buildPA(board(), sides, d, [])).toEqual(buildPA(board(), sides, fixed, []));
  });

  it("フリックの「その他」は1か所(出来事の起点の下)。2段目で、打者アウト・打者出塁・走者イベント に分かれる", () => {
    expect(PITCH.map["down>left"]).toEqual({ pa: ["other", { out: true }] });
    expect(PITCH.map["down>right"]).toEqual({ pa: ["other", {}] });
    expect(PITCH.map["down>down"]).toEqual({ during: "OTHER" });
    expect(Object.values(BATTER.map).some((v) => v?.[0] === "other")).toBe(false);
  });

  it("記録した打席を開き直しても「その他」のまま(打者の行き先・特記も同じ)", () => {
    for (const to of ["1", "3", "out"] as Dest[]) {
      const d = { ...move(makeDraft(board(), "other"), null, to), memo: "安全進塁" };
      const back = paToDraft(buildPA(board(), sides, d, []), board());
      expect(back.kind).toBe("other");
      expect(back.moves).toEqual(d.moves);
      expect(back.memo).toBe("安全進塁");
      expect(buildPA(board(), sides, back, [])).toEqual(buildPA(board(), sides, d, []));
    }
  });
});

describe("打席中の「その他」", () => {
  it("候補では誰も動かない。走者を動かして特記を書くと、その内容で記録される", () => {
    const d0 = makeDuringDraft(board(), "OTHER", null);
    expect(d0.moves.every((m) => m.to === "stay")).toBe(true);
    expect(buildDuring(d0)).toBeNull(); // 誰も動かなければ、記録しない
    const rec = buildDuring({ ...move(d0, "1", "2"), memo: "走塁妨害" });
    expect(rec).toEqual({ event: "OTHER", trigger_base: null, runners: [{ runner_id: "r1", from: "1", to: "2" }], note: "走塁妨害" });
    expect(duringToDraft(rec!, board())).toMatchObject({ event: "OTHER", memo: "走塁妨害" });
  });
});

describe("AI集計へのノート", () => {
  it("「その他」は、種類を読み替えずに、出塁かアウトかと、補足(特記)だけを書く", () => {
    const entries: OrderEntry[] = Array.from({ length: 9 }, (_, i) => ({ player_id: `r-P00${i + 1}`, order: i + 1, position_id: String(i + 1) as OrderEntry["position_id"] }));
    const base: GameDoc = { schema_version: "2.0", game: { id: "g1", date: "2026-11-01", opponent: "相手", league: null, home_away: null }, participants: [], lineup_snapshots: [], plate_appearances: [] };
    const b0 = board({ outs: 0, inning: 1, order: 1, slot: 2, batter: "o2", runners: { "1": "o1", "2": null, "3": null } });
    const during = buildDuring({ ...move(makeDuringDraft(b0, "OTHER", null), "1", "2"), memo: "走塁妨害" })!;
    const b1 = { ...b0, runners: { "1": null, "2": "o1", "3": null } } as Board;
    const noteOf = (d: Draft) => {
      const core: Core = { homeAway: "home", participants: entries.map((e) => ({ id: e.player_id, link: { kind: "roster" as const, player_id: e.player_id.slice(2) } })), lineups: [{ effective_from: { inning: 1, half: "top", before_order: null }, entries, reason: "start" }], during: [], pas: [buildPA(b1, sides, d, [during])] };
      return flickNote(base, core, (id) => id);
    };
    const reached = noteOf({ ...makeDraft(b1, "other"), memo: "打撃妨害" });
    expect(reached).toContain("2番 打席中にその他、一塁ランナーが二塁へ（走塁妨害）。その他、出塁。ノーアウト ランナー一二塁。補足：打撃妨害");
    expect(reached).not.toContain("打撃妨害。"); // 結果を「打撃妨害」と読み替えて書かない
    const out = noteOf({ ...move(makeDraft(b1, "other"), null, "out"), memo: "守備妨害" });
    expect(out).toContain("その他、アウト。1アウト ランナー二塁。補足：守備妨害");
  });
});
