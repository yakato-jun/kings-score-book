import { describe, it, expect } from "vitest";
import type { GameDoc, PlateAppearance } from "../types/v2";
import { applyInput, coreOfBase, hasChanges, inputOf, type Core } from "../flick/input";
import { flickNote } from "../flick/note";
import type { LineupVersion, OrderEntry } from "../flick/lineup";
import { buildPA, makeDraft, type Board } from "../flick/model";
import { outsMade } from "../agg";

// フリック入力の構造化情報(下敷きに対する差分)と、そこから作るノート(自由文のノートと同じ書き方の文章)の単体テスト。

const shell = (home_away: "home" | "away" | null = null): GameDoc => ({
  schema_version: "2.0",
  game: { id: "g1", date: "2026-11-01", opponent: "相手", league: null, home_away },
  participants: [{ id: "m1", link: { kind: "roster", player_id: "P001" } }],
  lineup_snapshots: [], plate_appearances: [],
});

const entries = (n = 9): OrderEntry[] => Array.from({ length: n }, (_, i) => ({ player_id: `r-P00${i + 1}`, order: i + 1, position_id: String(i + 1) as OrderEntry["position_id"] }));
const start = (es: OrderEntry[]): LineupVersion => ({ effective_from: { inning: 1, half: "top", before_order: null }, entries: es, reason: "start" });
const roster = (n = 9) => Array.from({ length: n }, (_, i) => ({ id: `r-P00${i + 1}`, link: { kind: "roster" as const, player_id: `P00${i + 1}` } }));
// 名前: r-P001 → 選手1 / g1 → 助っ人A
const nameOf = (id: string) => (id.startsWith("r-P00") ? `選手${id.slice(5)}` : id === "g1" ? "助っ人A" : id);

const pa = (o: Partial<PlateAppearance> & Pick<PlateAppearance, "inning" | "half" | "order" | "batter_id" | "result">): PlateAppearance => ({
  complete: true, runs: [], fielding: null, baserunning_during: [], baserunning_after: [], note: null, ...o,
});

function fullGame(): Core {
  return {
    homeAway: "away",
    participants: roster(),
    lineups: [start(entries())],
    during: [],
    pas: [
      pa({ inning: 1, half: "top", order: 1, batting_slot: 1, batter_id: "r-P001", result: "H1", fielding: { hit_to: "7", hit_type: "G", sequence: [], outs: [], errors: [] }, baserunning_after: [{ runner_id: "r-P001", from: null, to: "1" }] }),
      pa({ inning: 1, half: "top", order: 2, batting_slot: 2, batter_id: "r-P002", result: "OUT", fielding: { hit_to: "6", hit_type: "G", sequence: ["6", "4", "3"], outs: [{ at: "2", type: "force", runner_id: "r-P001" }, { at: "1", type: "force", runner_id: null }], errors: [] }, baserunning_after: [{ runner_id: "r-P001", from: "1", to: "out" }] }),
      pa({ inning: 1, half: "top", order: 3, batting_slot: 3, batter_id: "r-P003", result: "K", dropped_third_strike: true, baserunning_after: [{ runner_id: "r-P003", from: null, to: "1" }], annotations: [{ type: "other", detail: "捕手が後ろにそらした", source: "manual" }] }),
      pa({ inning: 1, half: "top", order: 4, batting_slot: 4, batter_id: "r-P004", result: "OUT", fielding: { hit_to: "8", hit_type: "F", sequence: [], outs: [], errors: [] } }),
      pa({ inning: 1, half: "bottom", order: 1, opponent_slot: 1, batter_id: "o1", result: "BB" }),
      pa({ inning: 1, half: "bottom", order: 2, opponent_slot: 2, batter_id: "o2", result: "HR", fielding: { hit_to: "9", hit_type: "F", sequence: [], outs: [], errors: [] },
        baserunning_during: [{ event: "SB", trigger_base: "1", runners: [{ runner_id: "o1", from: "1", to: "2" }], note: null }],
        baserunning_after: [{ runner_id: "o2", from: null, to: "home" }, { runner_id: "o1", from: "2", to: "home" }],
        runs: [{ runner_id: "o1", rbi: true, earned: true, cause: "hr", origin: "auto" }, { runner_id: "o2", rbi: true, earned: true, cause: "hr", origin: "auto" }] }),
    ],
  };
}

describe("構造化情報: 下敷きに対する差分", () => {
  it("未公開(空の下敷き)では、入力した全体が構造化情報になり、重ねると元に戻る", () => {
    const base = shell();
    const core = fullGame();
    const input = inputOf(base, core);
    expect(input.home_away).toBe("away");
    expect(input.pas).toHaveLength(6);
    expect(input.lineups).toHaveLength(1);
    expect(input.participants.map((p) => p.id)).toEqual(roster().map((p) => p.id)); // 下敷きにいる m1 は含めない
    const back = applyInput(base, JSON.parse(JSON.stringify(input)));
    expect(back.pas).toEqual(core.pas);
    expect(back.lineups).toEqual(core.lineups);
    expect(back.homeAway).toBe("away");
  });

  it("下敷きと同じ内容なら構造化情報は空で、ノートも空", () => {
    const base = shell("home");
    expect(hasChanges(inputOf(base, coreOfBase(base)))).toBe(false);
    expect(flickNote(base, coreOfBase(base), nameOf)).toBe("");
  });
});

describe("ノート: 自由文のノートと同じ書き方の文章", () => {
  const lines = flickNote(shell(), fullGame(), nameOf).split("\n");

  it("先攻・後攻 → スタメン → 回の見出しと打席 の順。構造化データ(JSON)は出さない", () => {
    expect(lines.slice(0, 4)).toEqual(["N-KINGS は先攻", "", "N-KINGS スタメン", "1番 ピッチャー 選手1"]);
    expect(lines).toContain("1回表");
    expect(lines).toContain("1回裏");
    expect(lines.join("\n")).not.toMatch(/[{}"]/);
  });

  it("1打席1行: 打順・打者・プレー・打席後のアウト数と走者", () => {
    expect(lines).toContain("1番 選手1 レフトヒット。ノーアウト ランナー一塁");
  });

  it("併殺: 送球順と、走者のアウトを書く", () => {
    expect(lines).toContain("2番 選手2 ショートゴロ（6-4-3）。一塁ランナーがアウト。2アウト ランナーなし");
  });

  it("振り逃げ: 打者の一塁到達と、特記を補足として書く", () => {
    expect(lines).toContain("3番 選手3 三振（振り逃げ）。打者は一塁へ。2アウト ランナー一塁。補足：捕手が後ろにそらした");
  });

  it("振り逃げで一塁アウト: 三振＋送球でのアウトとして記録し、アウトを数える", () => {
    const board: Board = { inning: 1, half: "bottom", outs: 1, runners: { "1": null, "2": null, "3": null }, batter: "o3", slot: 3, order: 3 };
    const d = makeDraft(board, "K", null, { droppedK: true });
    const built = buildPA(board, { ownHalf: "top" }, { ...d, moves: d.moves.map((m) => (m.from === null ? { ...m, to: "out" as const } : m)) }, []);
    expect(built.fielding).toMatchObject({ hit_type: "K", sequence: ["2", "3"], outs: [{ at: "1", type: "force", runner_id: null }] });
    expect(outsMade(built)).toBe(1);
    const core = fullGame();
    const out = flickNote(shell(), { ...core, pas: [...core.pas, { ...built, order: 3 }] }, nameOf).split("\n");
    expect(out.at(-1)).toBe("3番 三振（振り逃げを試みたが、2-3の送球で一塁でアウト）。1アウト ランナーなし");
  });

  it("牽制は行き先で書き分ける(アウト / 悪送球で進塁)", () => {
    const core = fullGame();
    const walk = pa({ inning: 1, half: "bottom", order: 3, opponent_slot: 3, batter_id: "o3", result: "BB", baserunning_after: [{ runner_id: "o3", from: null, to: "1" }] });
    const k = (to: string) => pa({ inning: 1, half: "bottom", order: 4, opponent_slot: 4, batter_id: "o4", result: "K", baserunning_during: [{ event: "PO", trigger_base: "1", runners: [{ runner_id: "o3", from: "1", to }], note: null }] });
    const line = (to: string) => flickNote(shell(), { ...core, pas: [...core.pas, walk, k(to)] }, nameOf).split("\n").at(-1);
    expect(line("out")).toBe("4番 打席中に一塁ランナーが牽制でアウト。三振。2アウト ランナーなし");
    expect(line("3")).toBe("4番 打席中に牽制の悪送球で一塁ランナーが三塁へ。三振。1アウト ランナー三塁");
  });

  it("選手マスタに同じ姓の選手がいる人には、マスタIDを添える", () => {
    const masters = [{ id: "P001", name: "選手1 太郎" }, { id: "P050", name: "選手1 次郎" }, { id: "P002", name: "選手2" }];
    const out = flickNote(shell(), fullGame(), nameOf, masters).split("\n");
    expect(out).toContain("1番 ピッチャー 選手1（P001）");
    expect(out).toContain("2番 キャッチャー 選手2");
    expect(out).toContain("1番 選手1（P001） レフトヒット。ノーアウト ランナー一塁");
  });

  it("安打のあと打者走者が塁上でアウト: 打者のアウトを走者の動きに記録し、ノートにも書く", () => {
    const board: Board = { inning: 1, half: "bottom", outs: 0, runners: { "1": null, "2": null, "3": null }, batter: "o3", slot: 3, order: 3 };
    const d = makeDraft(board, "hit", "7", { bases: 1 });
    const built = buildPA(board, { ownHalf: "top" }, { ...d, moves: d.moves.map((m) => (m.from === null ? { ...m, to: "out" as const } : m)) }, []);
    expect(built.baserunning_after).toEqual([{ runner_id: "o3", from: null, to: "out" }]);
    expect(built.fielding?.outs).toEqual([{ at: "2", type: "tag", runner_id: null }]);
    expect(outsMade(built)).toBe(1);
    const core = fullGame();
    const out = flickNote(shell(), { ...core, pas: [...core.pas, { ...built, order: 3 }] }, nameOf).split("\n");
    expect(out.at(-1)).toBe("3番 レフトヒット。打者走者はアウト。1アウト ランナーなし");
  });

  it("凡打の打者アウトは、走者の動きには書かない(結果が表す)", () => {
    const board: Board = { inning: 1, half: "bottom", outs: 0, runners: { "1": null, "2": null, "3": null }, batter: "o3", slot: 3, order: 3 };
    expect(buildPA(board, { ownHalf: "top" }, makeDraft(board, "ground", "6"), []).baserunning_after).toEqual([]);
  });

  it("3アウト目は「3アウトチェンジ」", () => {
    expect(lines).toContain("4番 選手4 センターフライ。3アウトチェンジ");
  });

  it("四球の押し出しは書かない(サーバーが自動で進める)。打席後の走者の状態で伝える", () => {
    const core = fullGame();
    const walk = pa({ inning: 1, half: "bottom", order: 3, opponent_slot: 3, batter_id: "o3", result: "BB", baserunning_after: [{ runner_id: "o3", from: null, to: "1" }] });
    const loaded = pa({ inning: 1, half: "bottom", order: 4, opponent_slot: 4, batter_id: "o4", result: "BB", baserunning_after: [{ runner_id: "o4", from: null, to: "1" }, { runner_id: "o3", from: "1", to: "2" }] });
    const out = flickNote(shell(), { ...core, pas: [...core.pas, walk, loaded] }, nameOf).split("\n");
    expect(out).toContain("4番 フォアボール。ノーアウト ランナー一二塁");
  });

  it("1人で処理したゴロは、送球が無いことを書く", () => {
    const core = fullGame();
    const g = pa({ inning: 1, half: "bottom", order: 3, opponent_slot: 3, batter_id: "o3", result: "OUT", fielding: { hit_to: "3", hit_type: "G", sequence: ["3"], outs: [{ at: "1", type: "force", runner_id: null }], errors: [] } });
    expect(flickNote(shell(), { ...core, pas: [...core.pas, g] }, nameOf).split("\n")).toContain("3番 ファーストゴロ（送球なし、自分でアウトにした）。1アウト ランナーなし");
  });

  it("相手の打者は打順だけ。打席中の出来事・走者の生還・得点を書く(打者が結果どおりに着く塁は書かない)", () => {
    expect(lines).toContain("1番 フォアボール。ノーアウト ランナー一塁");
    expect(lines).toContain("2番 打席中に一塁ランナーが盗塁、二塁へ。ライトホームラン。二塁ランナーが生還。2点。ノーアウト ランナーなし");
  });
});

describe("ノート: 試合中のオーダー変更", () => {
  it("交代・守備変更は、有効になる打席の直前に、人ごとの1行で書く", () => {
    const core = fullGame();
    // 1回表3番目の打席の前: 3番(選手3・ファースト)が退き、助っ人(マスタ外)が3番・ファーストに入る。4番と5番の守備を入れ替える
    const next = core.lineups[0].entries
      .filter((e) => e.player_id !== "r-P003")
      .map((e) => (e.player_id === "r-P004" ? { ...e, position_id: "5" as const } : e.player_id === "r-P005" ? { ...e, position_id: "4" as const } : e));
    next.splice(2, 0, { player_id: "g1", order: 3, position_id: "3" });
    const changed: Core = {
      ...core,
      participants: [...core.participants, { id: "g1", link: { kind: "guest", name: "助っ人A" } }],
      lineups: [...core.lineups, { effective_from: { inning: 1, half: "top", before_order: 3 }, entries: next, reason: "substitution" }],
      pas: core.pas.map((p) => (p.order === 3 && p.half === "top" ? { ...p, batter_id: "g1" } : p)),
    };
    const lines = flickNote(shell(), changed, nameOf).split("\n");
    const i = lines.indexOf("N-KINGS 選手・守備の変更（次の打席の前から）");
    expect(lines[i - 1]).toMatch(/^2番 選手2 /);
    // 1行に1つのことだけ。先に守備位置、あとに打順
    expect(lines.slice(i + 1, i + 7)).toEqual([
      "選手3 ファースト→ベンチ",
      "選手4 セカンド→サード",
      "選手5 サード→セカンド",
      "助っ人A（助っ人） ベンチ→ファースト",
      "選手3 打順3番から外れる",
      "助っ人A（助っ人） 打順3番に入る",
    ]);
    expect(lines[i + 7]).toMatch(/^3番 助っ人A（助っ人） 三振（振り逃げ）/);
  });

  it("まだ打席が無い時点からの変更は、最後に、いつからかを添えて書く", () => {
    const core = fullGame();
    const next = core.lineups[0].entries.map((e) => (e.order === 1 ? { ...e, position_id: "2" as const } : e.order === 2 ? { ...e, position_id: "1" as const } : e));
    const changed: Core = { ...core, lineups: [...core.lineups, { effective_from: { inning: 1, half: "bottom", before_order: 3 }, entries: next, reason: "defensive_change" }] };
    const lines = flickNote(shell(), changed, nameOf).split("\n");
    expect(lines.slice(-3)).toEqual(["N-KINGS 選手・守備の変更（1回裏 3番目の打席の前から）", "選手1 ピッチャー→キャッチャー", "選手2 キャッチャー→ピッチャー"]);
  });
});

describe("ノート: 公開後は変更点だけ", () => {
  it("公開版の打席を1つ直すと、その打席だけを「修正」として書く", () => {
    const published = fullGame();
    const base: GameDoc = { ...shell("away"), participants: published.participants, plate_appearances: published.pas };
    const core = coreOfBase(base);
    const fixed: PlateAppearance = { ...core.pas[3], result: "H2", baserunning_after: [{ runner_id: "r-P004", from: null, to: "2" }, { runner_id: "r-P003", from: "1", to: "home" }], runs: [{ runner_id: "r-P003", rbi: true, earned: true, cause: "hit", origin: "auto" }] };
    const next: Core = { ...core, pas: core.pas.map((p, i) => (i === 3 ? fixed : p)) };
    expect(inputOf(base, next).pas).toEqual([fixed]);
    expect(applyInput(base, inputOf(base, next)).pas[3]).toEqual(fixed);
    expect(flickNote(base, next, nameOf).split("\n")).toEqual([
      "1回表",
      "1回表 4番目の打席を次の内容に修正：4番 選手4 センター2ベースヒット。一塁ランナーが生還。1点。2アウト ランナー二塁",
    ]);
  });
});
