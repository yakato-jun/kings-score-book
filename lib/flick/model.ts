// フリック入力の盤面と下書き(Draft)。下書きを確定すると PlateAppearance / 打席中イベントになる純関数群。
// 進塁の既定は単純ルール: ゴロ/四死球/失策=押し出される走者だけ進む、フライ/三振=進まない、安打=全員が打者と同じ数だけ進む。
// 打者・走者のIDは GameDoc の参加者ID(自軍)/ "o{打順}"(相手) を使う。盤面は保存せず、打席の並びから導出する(lib/flick/derive)。
import type { PlateAppearance, ResultCode, Half, BaserunMove, BaserunDuring, FieldingOut, Runners } from "../types/v2";
import { deriveRuns } from "../ops/gamestate";

export type Base = "1" | "2" | "3";
export type Dest = "stay" | "1" | "2" | "3" | "home" | "out";
export const BASES: Base[] = ["1", "2", "3"];

export interface Board {
  inning: number;
  half: Half;
  outs: number;
  runners: Record<Base, string | null>;
  batter: string; // この打席の打者ID
  slot: number; // 打者の打順(自軍=batting_slot / 相手=opponent_slot)
  order: number; // 半イニング内の打席通番
}

export interface Move {
  runner_id: string;
  from: Base | null; // null=打者
  to: Dest;
}

export type DraftKind = "ground" | "fly" | "hit" | "error" | "K" | "BB" | "HBP" | "SH" | "during";

export interface Draft {
  kind: DraftKind;
  result: ResultCode;
  hitTo: string | null;
  hitType: "G" | "F" | "L" | null;
  foul: boolean;
  droppedK: boolean; // 振り逃げ
  intentional: boolean; // 敬遠
  event?: DuringEvent; // kind=during のときの打席中イベント
  triggerBase?: Base | null; // 盗塁などの対象走者の塁
  sequence: string[];
  moves: Move[];
  memo: string; // 特記事項(特殊なプレーの補足。AI集計が読んで整合させる)
}

export interface DraftOpt { liner?: boolean; foul?: boolean; bases?: number; droppedK?: boolean; intentional?: boolean }

/** 自軍が攻撃する表裏(打順を batting_slot / opponent_slot のどちらに書くかに使う) */
export interface Sides { ownHalf: Half }

const next = (b: Base, n: number): Dest => {
  const v = Number(b) + n;
  return v >= 4 ? "home" : (String(v) as Base);
};

/** 走者の既定移動。forced=押し出しのみ / all=全員 n 個進む / none=動かない */
function runnerMoves(board: Board, rule: "forced" | "all" | "none", n = 1): Move[] {
  const r = board.runners;
  const forcedOf = (b: Base): boolean => (b === "1" ? true : b === "2" ? !!r["1"] : !!r["1"] && !!r["2"]);
  return BASES.filter((b) => r[b]).map((b) => {
    let to: Dest = "stay";
    if (rule === "all") to = next(b, n);
    else if (rule === "forced" && forcedOf(b)) to = next(b, 1);
    return { runner_id: r[b]!, from: b, to };
  });
}

function emptyDraft(kind: DraftKind, pos: string | null, opt: DraftOpt): Draft {
  return { kind, result: null, hitTo: pos, hitType: null, foul: false, droppedK: !!opt.droppedK, intentional: !!opt.intentional, sequence: [], moves: [], memo: "" };
}

export function makeDraft(board: Board, kind: DraftKind, pos: string | null = null, opt: DraftOpt = {}): Draft {
  const d = emptyDraft(kind, pos, opt);
  const batter = (to: Dest): Move => ({ runner_id: board.batter, from: null, to });
  switch (kind) {
    case "ground":
      d.result = "OUT"; d.hitType = "G";
      d.sequence = pos === "3" ? ["3"] : pos ? [pos, "3"] : [];
      // 3アウト目になるゴロでは走者は進まない(回が終わる)
      d.moves = [batter("out"), ...runnerMoves(board, board.outs >= 2 ? "none" : "forced")];
      break;
    case "fly":
      d.result = "OUT"; d.hitType = opt.liner ? "L" : "F"; d.foul = !!opt.foul;
      d.moves = [batter("out"), ...runnerMoves(board, "none")];
      break;
    case "hit": {
      const n = opt.bases ?? 1;
      d.result = (["H1", "H2", "H3", "HR"] as const)[n - 1];
      d.hitType = pos && Number(pos) >= 7 ? "F" : "G";
      d.moves = [batter(n === 4 ? "home" : (String(n) as Base)), ...runnerMoves(board, "all", n)];
      break;
    }
    case "error":
      d.result = "E"; d.hitType = "G";
      d.moves = [batter("1"), ...runnerMoves(board, "forced")];
      break;
    case "K":
      d.result = "K";
      // 振り逃げ: 打者は一塁へ、押し出される走者が進む
      d.moves = opt.droppedK ? [batter("1"), ...runnerMoves(board, "forced")] : [batter("out"), ...runnerMoves(board, "none")];
      break;
    case "BB":
    case "HBP":
      d.result = kind;
      d.moves = [batter("1"), ...runnerMoves(board, "forced")];
      break;
    case "SH":
      d.result = "SH"; d.hitType = "G";
      d.moves = [batter("out"), ...runnerMoves(board, "all", 1)];
      break;
    case "during":
      throw new Error("打席中イベントは makeDuringDraft で作る");
  }
  return d;
}

/** 移動を盤面へ適用(アウト・走者を更新) */
export function applyMoves(board: Board, moves: Move[]): Board {
  const runners: Record<Base, string | null> = { ...board.runners };
  let outs = board.outs;
  for (const m of moves) if (m.from && m.to !== "stay") runners[m.from] = null;
  for (const m of moves) {
    if (m.to === "out") outs++;
    else if (m.to === "1" || m.to === "2" || m.to === "3") runners[m.to] = m.runner_id;
    else if (m.to === "stay" && m.from) runners[m.from] = m.runner_id;
  }
  return { ...board, outs, runners };
}


const toRunners = (r: Record<Base, string | null>): Runners => ({ first: r["1"], second: r["2"], third: r["3"] });
const toWire = (m: Move): BaserunMove => ({ runner_id: m.runner_id, from: m.from, to: m.to as string });
/** 記録に書く順: 前の走者(三塁)から、打者は最後(既存の記録と同じ。サーバは走者の移動をこの順に読む) */
const leadFirst = (a: Move, b: Move) => Number(b.from ?? 0) - Number(a.from ?? 0);

/**
 * 下書きを打席にする(d=null は走塁死で3アウトになった未完了打席)。既存記録の形式に合わせる:
 * 打者が塁に出れば baserunning_after に打者の移動(from:null)を含め、打者アウトは含めない。得点は deriveRuns で導出。
 */
export function buildPA(board: Board, sides: Sides, d: Draft | null, during: BaserunDuring[]): PlateAppearance {
  const moves = d?.moves ?? [];
  const own = board.half === sides.ownHalf;
  // 結果そのものが打者アウトの打席(凡打・三振・犠打)か。そうでない打席(安打・失策・四死球)で打者がアウトになるのは、
  // 塁に出たあとの走塁死(単打で二塁を狙ってアウト、など)。
  const outByResult = d?.result === "OUT" || d?.result === "K" || d?.result === "SH";
  const batterBase: Record<string, string> = { H1: "2", H2: "3", H3: "home", E: "2", BB: "2", HBP: "2" }; // 結果どおりの塁の、1つ先
  const outs: FieldingOut[] = moves
    .filter((m) => m.to === "out")
    .map((m) => {
      const rid = m.from === null ? null : m.runner_id;
      // 出塁した打者の走塁死: 結果どおりの塁の1つ先でタッチアウト、として記録する(どの塁かは画面では入れられない)
      if (m.from === null && !outByResult) return { at: batterBase[d?.result ?? ""] ?? "2", type: "tag", runner_id: rid };
      if (m.from === null && d?.result === "K") return { at: "K", type: "catch", runner_id: rid };
      if (m.from === null && d?.hitType !== "G") return { at: d?.hitTo ?? "-", type: "catch", runner_id: rid };
      return { at: m.from === null ? "1" : (next(m.from, 1) as string), type: "force", runner_id: rid };
    });
  // 振り逃げで打者が一塁でアウト: 既存の記録と同じく「三振＋捕手から一塁への送球でアウト」で表す
  // (振り逃げの印だけだと、打者が塁に出たものとして数えられ、アウトが増えない)
  const droppedOut = !!d && d.result === "K" && d.droppedK && moves.some((m) => m.from === null && m.to === "out");
  const pa: PlateAppearance = {
    inning: board.inning,
    half: board.half,
    order: board.order,
    ...(own ? { batting_slot: board.slot } : { opponent_slot: board.slot }),
    batter_id: board.batter,
    result: d ? d.result : "INC",
    complete: !!d,
    runs: [],
    fielding: droppedOut
      ? { hit_to: null, hit_type: "K", sequence: ["2", "3"], outs: [{ at: "1", type: "force", runner_id: null }], errors: [] }
      : d && (d.hitTo || d.sequence.length)
      ? { hit_to: d.hitTo, hit_type: d.hitType, sequence: d.sequence, outs, errors: d.result === "E" && d.hitTo ? [{ pos: d.hitTo, type: "fielding" }] : [] }
      : null,
    baserunning_during: during,
    // 打者アウトは、結果そのものがアウトの打席では書かない(結果が表す)。出塁した打者の走塁死は書く(既存の記録と同じ)
    baserunning_after: moves.filter((m) => m.to !== "stay" && !(m.from === null && m.to === "out" && outByResult)).sort(leadFirst).map(toWire),
    ...(d?.droppedK ? { dropped_third_strike: true } : {}),
    ...(d?.intentional ? { intentional: true } : {}),
    note: d?.foul ? "ファウルフライ" : null,
    ...(d?.memo.trim() ? { annotations: [{ type: "other" as const, detail: d.memo.trim(), source: "manual" as const }] } : {}),
  };
  return { ...pa, runs: deriveRuns(toRunners(board.runners), pa) };
}

// ---- 打席中イベント ----
export type DuringEvent = "SB" | "CS" | "PO" | "WP" | "PB" | "BK";
export const DURING_LABEL: Record<DuringEvent, string> = { SB: "盗塁", CS: "盗塁死", PO: "牽制死", WP: "暴投", PB: "捕逸", BK: "ボーク" };
const needsRunner = (e: DuringEvent) => e === "SB" || e === "CS" || e === "PO";

/** 打席中イベントの下書き。全走者を並べ、イベントの既定の動きを入れる(対象外の走者はそのまま) */
export function makeDuringDraft(board: Board, ev: DuringEvent, base: Base | null): Draft {
  const d = emptyDraft("during", null, {});
  d.event = ev;
  d.triggerBase = base;
  d.moves = runnerMoves(board, "none").map((m) => {
    if (needsRunner(ev)) return m.from === base ? { ...m, to: ev === "SB" ? next(base!, 1) : "out" } : m;
    return { ...m, to: next(m.from!, 1) };
  });
  return d;
}

/** 打席中イベントの記録(動いた走者だけ)。動いた走者がいなければ null */
export function buildDuring(d: Draft): BaserunDuring | null {
  const moves = d.moves.filter((m) => m.to !== "stay");
  if (!d.event || !moves.length) return null;
  return { event: d.event, trigger_base: d.triggerBase ?? null, runners: [...moves].sort(leadFirst).map(toWire), note: d.memo.trim() || null };
}

/** 記録済みの打席中イベントを盤面へ適用する */
export function applyDuring(board: Board, rec: BaserunDuring): Board {
  const moves: Move[] = (rec.runners ?? []).map((m) => ({ runner_id: m.runner_id, from: (m.from as Base | null) ?? null, to: m.to as Dest }));
  return applyMoves(board, moves);
}

/** 打者が結果どおりに着く塁(記録に打者の移動が無いときの既定。公開版の記録は、結果どおりの到達を書かない) */
const STD_DEST: Record<string, Dest> = { H1: "1", H2: "2", H3: "3", HR: "home", BB: "1", HBP: "1", E: "1", FC: "1", CI: "1" };

/** 記録済みの打席を下書きに戻す(その打席だけを編集するため)。board はこの打席の打席中イベント適用後の盤面 */
export function paToDraft(pa: PlateAppearance, board: Board): Draft {
  const f = pa.fielding;
  const kind: DraftKind =
    pa.result === "OUT" ? (f?.hit_type === "G" ? "ground" : "fly")
    : pa.result === "H1" || pa.result === "H2" || pa.result === "H3" || pa.result === "HR" ? "hit"
    : pa.result === "E" ? "error"
    : pa.result === "K" ? "K"
    : pa.result === "BB" || pa.result === "HBP" ? pa.result
    : pa.result === "SH" ? "SH"
    : "ground";
  const d = emptyDraft(kind, f?.hit_to ?? null, { droppedK: !!pa.dropped_third_strike, intentional: !!pa.intentional });
  d.result = pa.result;
  d.hitType = (f?.hit_type === "G" || f?.hit_type === "L" ? f.hit_type : f?.hit_type ? "F" : null);
  d.foul = pa.note === "ファウルフライ";
  d.sequence = [...(f?.sequence ?? [])];
  d.memo = (pa.annotations ?? []).filter((a) => a.type === "other" && a.source === "manual").map((a) => a.detail).join("\n");
  const after = pa.baserunning_after ?? [];
  const batterMove = after.find((m) => m.from === null);
  d.moves = [
    { runner_id: board.batter, from: null, to: (batterMove?.to as Dest) ?? (STD_DEST[pa.result ?? ""] ?? "out") },
    ...BASES.filter((b) => board.runners[b]).map((b) => {
      const m = after.find((x) => x.runner_id === board.runners[b] && x.from === b);
      return { runner_id: board.runners[b]!, from: b, to: (m?.to as Dest) ?? "stay" };
    }),
  ];
  return d;
}
