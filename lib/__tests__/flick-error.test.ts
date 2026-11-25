import { describe, it, expect } from "vitest";
import type { GameDoc } from "../types/v2";
import { paResultLabel } from "../lineup";
import { buildPA, makeDraft, paToDraft, ERROR_REASON, type Board, type Dest, type Draft } from "../flick/model";
import { flickNote } from "../flick/note";
import type { Core } from "../flick/input";
import type { OrderEntry } from "../flick/lineup";

// フリック入力の失策: 「誰の・どんな失策か」を、打球を処理した野手とは別に入れられる。
// 失策出塁か野選か、失策で還った走者に打点を付けないことは、入力者に判断させず、記録を組むときに決める。

const board = (o: Partial<Board> = {}): Board => ({
  inning: 2, half: "top", order: 4, slot: 8, batter: "o8", outs: 1,
  runners: { "1": null, "2": "r2", "3": "r3" }, ...o,
} as Board);
const sides = { ownHalf: "bottom" as const };
const move = (d: Draft, from: string | null, to: Dest): Draft => ({ ...d, moves: d.moves.map((m) => (m.from === from ? { ...m, to } : m)) });
const withError = (d: Draft, pos: string, type: string): Draft => ({ ...d, errors: [...d.errors, { pos, type }] });

describe("失策", () => {
  it("投ゴロで、捕手が悪送球。2者生還・打者は三塁 → 捕手の失策で出塁。打点は付かない", () => {
    let d = makeDraft(board(), "ground", "1");
    d = move(move(move(d, null, "3"), "3", "home"), "2", "home");
    d = withError({ ...d, sequence: ["1", "2", "5"] }, "2", "throwing");
    const pa = buildPA(board(), sides, d, []);
    expect(pa.result).toBe("E");
    expect(pa.fielding).toMatchObject({ hit_to: "1", sequence: ["1", "2", "5"], errors: [{ pos: "2", type: "throwing" }] });
    expect(pa.runs.map((r) => [r.runner_id, r.cause, r.rbi, r.earned])).toEqual([["r3", "error", false, false], ["r2", "error", false, false]]);
    // 表示は、打球を処理した投手ではなく、失策した捕手で出す
    expect(paResultLabel(pa).text).toBe("捕失");
  });

  it("守備位置を「失策」でフリックした打席は、その野手の失策で出塁。送球か捕球かは決めない(入力者が選ぶ)", () => {
    const d = makeDraft(board(), "error", "6");
    const pa = buildPA(board(), sides, d, []);
    expect(pa.result).toBe("E");
    expect(pa.fielding?.errors).toEqual([{ pos: "6", type: "fielding" }]);
    expect(paResultLabel(pa).text).toBe("遊失");
    // 入力者が送球を選んだら、そのとおりに記録する
    const thrown = buildPA(board(), sides, { ...d, errors: [{ pos: "6", type: "throwing" }] }, []);
    expect(thrown.fielding?.errors).toEqual([{ pos: "6", type: "throwing" }]);
  });

  it("ゴロで打者が塁に出て、失策が無ければ野選。失策を足すと失策出塁、消すと野選に戻る", () => {
    const safe = move(makeDraft(board(), "ground", "6"), null, "1");
    expect(buildPA(board(), sides, safe, []).result).toBe("FC");
    const e = withError(safe, "3", "fielding");
    expect(buildPA(board(), sides, e, []).result).toBe("E");
    expect(buildPA(board(), sides, { ...e, errors: [] }, []).result).toBe("FC");
  });

  it("打者はアウトだが、別の野手の失策で走者が還った → 凡打のまま、生還は失策による(打点なし)", () => {
    const d = withError(move(makeDraft(board({ outs: 0 }), "ground", "4"), "3", "home"), "3", "throwing");
    const pa = buildPA(board({ outs: 0 }), sides, d, []);
    expect(pa.result).toBe("OUT");
    expect(pa.baserunning_after).toEqual([{ runner_id: "r3", from: "3", to: "home", reason: ERROR_REASON }]);
    expect(pa.runs.map((r) => [r.cause, r.rbi])).toEqual([["error", false]]);
  });

  it("安打の打席の失策は、失策として記録するが、生還は安打によるもの(打点あり)のまま", () => {
    const b = board({ outs: 0 });
    const d = withError(move(makeDraft(b, "hit", "8", { bases: 1 }), "2", "home"), "8", "throwing");
    const pa = buildPA(b, sides, d, []);
    expect(pa.result).toBe("H1");
    expect(pa.fielding?.errors).toEqual([{ pos: "8", type: "throwing" }]);
    expect(pa.runs.every((r) => r.cause === "hit" && r.rbi)).toBe(true);
  });

  it("失策出塁の打席を開き直しても、同じ内容に戻る", () => {
    let d = move(makeDraft(board(), "ground", "1"), null, "3");
    d = withError({ ...d, sequence: ["1", "2", "5"] }, "2", "throwing");
    const pa = buildPA(board(), sides, d, []);
    expect(paToDraft(pa, board())).toEqual(d);
    expect(buildPA(board(), sides, paToDraft(pa, board()), [])).toEqual(pa);
  });

  it("ノートには、打球・送球と、誰のどんな失策で出塁したかを書く。種類は選んだとおりに書き、未選択なら書かない", () => {
    const entries: OrderEntry[] = Array.from({ length: 9 }, (_, i) => ({ player_id: `r-P00${i + 1}`, order: i + 1, position_id: String(i + 1) as OrderEntry["position_id"] }));
    const base: GameDoc = { schema_version: "2.0", game: { id: "g1", date: "2026-11-01", opponent: "相手", league: null, home_away: null }, participants: [], lineup_snapshots: [], plate_appearances: [] };
    const b0 = board({ outs: 0, inning: 1, order: 1, slot: 1, batter: "o1" });
    const noteOf = (d: Draft) => {
      const core: Core = { homeAway: "home", participants: entries.map((e) => ({ id: e.player_id, link: { kind: "roster" as const, player_id: e.player_id.slice(2) } })), lineups: [{ effective_from: { inning: 1, half: "top", before_order: null }, entries, reason: "start" }], during: [], pas: [buildPA(b0, sides, d, [])] };
      return flickNote(base, core, (id) => id);
    };
    // 投ゴロ、捕手の送球の失策
    let d = move(move(move(makeDraft(b0, "ground", "1"), null, "3"), "3", "home"), "2", "home");
    d = withError({ ...d, sequence: ["1", "2", "5"] }, "2", "throwing");
    expect(noteOf(d)).toContain("ピッチャーゴロ（1-2-5）、キャッチャーの送球エラーで出塁");
    expect(noteOf(d)).toContain("打者は三塁へ");
    // 打球を処理した野手の失策: 候補は捕球。選んだ種類を書く。種類が未選択なら書かない
    const e6 = makeDraft(b0, "error", "6");
    expect(noteOf(e6)).toContain("ショート捕球エラー");
    expect(noteOf({ ...e6, errors: [{ pos: "6", type: "" }] })).toContain("ショートエラー");
    expect(noteOf({ ...e6, errors: [{ pos: "6", type: "throwing" }] })).toContain("ショート送球エラー");
    expect(noteOf({ ...e6, errors: [{ pos: "6", type: "fielding" }] })).toContain("ショート捕球エラー");
  });
});
