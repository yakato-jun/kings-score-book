// フリック入力の盤面と下書き(Draft)。下書きを確定すると PlateAppearance / 打席中イベントになる純関数群。
// 進塁の既定は単純ルール: ゴロ/四死球/失策=押し出される走者だけ進む、フライ/三振=進まない、安打=全員が打者と同じ数だけ進む。
// 打者・走者のIDは GameDoc の参加者ID(自軍)/ "o{打順}"(相手) を使う。盤面は保存せず、打席の並びから導出する(lib/flick/derive)。
import type { PlateAppearance, ResultCode, Half, BaserunMove, BaserunDuring, FieldingOut, Runners } from "../types/v2";
import { deriveRuns } from "../ops/gamestate";
import { isDroppedK } from "../agg";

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

// other=その他(打撃妨害・守備妨害など、決まった種類に入らない打席の終わり方。種類は決めつけず、打者の行き先と特記で表す)
export type DraftKind = "ground" | "fly" | "hit" | "error" | "K" | "BB" | "HBP" | "SH" | "other" | "during";

export interface Draft {
  kind: DraftKind;
  result: ResultCode;
  hitTo: string | null;
  hitType: "G" | "F" | "L" | null;
  foul: boolean;
  droppedK: boolean; // 振り逃げ
  droppedBy: "WP" | "PB" | null; // 振り逃げの原因(暴投・捕逸)。打者の移動の理由として記録する
  intentional: boolean; // 敬遠
  event?: DuringEvent; // kind=during のときの打席中イベント
  triggerBase?: Base | null; // 盗塁などの対象走者の塁
  sequence: string[];
  moves: Move[];
  memo: string; // 特記事項(特殊なプレーの補足。AI集計が読んで整合させる)
  unclear: boolean; // 「あとで確認」の印(判断がつかないまま先へ進んだプレー。試合のあとで直す)
  // 失策(誰の・どんな)。打球を処理した野手とは別に入れられる(投ゴロで、捕手が悪送球 など)。
  // type: throwing=送球の失策(悪送球) / それ以外(fielding・過去の記録の文字列・空)=種類を分けない失策
  errors: { pos: string; type: string }[];
}

/** 振り逃げの原因を、打者の移動の理由に書くときの言葉 */
export const DROPPED_REASON: Record<"WP" | "PB", string> = { WP: "暴投", PB: "捕逸" };

/** 失策による生還に付ける理由(得点の導出が、これを見て打点なし・失策による得点にする) */
export const ERROR_REASON = "失策による";

/**
 * 「その他」の打席の印(打席の note に入れる)。これはフリック入力の側の決まりで、記録の結果の種類には「その他」が無い。
 * 盤面を導出するために、結果は 打者が塁に出た=CI / アウト=OUT で持つが、種類を表すものではない(表示もAIへのノートも「その他」と書く)。
 */
export const OTHER_NOTE = "その他";

/** 「あとで確認」の印の記録(入力者が付けた要確認) */
export const UNCLEAR_DETAIL = "あとで確認";

/** out=「その他」で打者がアウトになる候補にする */
export interface DraftOpt { liner?: boolean; foul?: boolean; bases?: number; droppedK?: boolean; droppedBy?: "WP" | "PB"; intentional?: boolean; out?: boolean }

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
  return { kind, result: null, hitTo: pos, hitType: null, foul: false, droppedK: !!opt.droppedK, droppedBy: opt.droppedBy ?? null, intentional: !!opt.intentional, sequence: [], moves: [], memo: "", unclear: false, errors: [] };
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
      // 打球を処理した野手の失策で出塁。中身は「ゴロ＋打者は一塁＋その野手の失策」(buildPA が失策出塁にする)。
      // 種類は、悪送球でない失策を候補にする(悪送球のときは、候補の失策を押して直す)。
      // 以後は普通のゴロと同じに直せる(別の野手の失策を足す・打者の行き先を変える)
      d.kind = "ground"; d.result = "OUT"; d.hitType = "G";
      d.errors = pos ? [{ pos, type: "fielding" }] : [];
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
    case "other":
      // 打者出塁=打者は一塁へ、押し出される走者が進む(打撃妨害など) / 打者アウト=走者は動かない(守備妨害など)。
      // 行き先は候補の打者・走者を押して直す。結果は buildPA が打者の行き先から決める
      d.result = "CI";
      d.moves = opt.out ? [batter("out"), ...runnerMoves(board, "none")] : [batter("1"), ...runnerMoves(board, "forced")];
      break;
    case "during":
      throw new Error("打席中イベントは makeDuringDraft で作る");
  }
  return d;
}

const AHEAD: Record<Base, Dest[]> = { "1": ["2", "3", "home"], "2": ["3", "home"], "3": ["home"] };

/** 選べる行き先。走者=今の塁(stay)・先の塁・生還・アウト / 打者=結果ごと(選ぶ余地が無い結果は空) */
export function destChoices(d: Draft, m: Move): Dest[] {
  if (m.from !== null) return ["stay", ...AHEAD[m.from], "out"];
  switch (d.kind) {
    case "other": return ["1", "2", "3", "home", "out"];
    case "ground": case "SH": return ["out", "1", "2", "3", "home"]; // 塁に出た=野選か失策(ゴロ)・犠打で打者も生きた。送球が逸れて先の塁まで進むこともある
    case "K": return d.droppedK ? ["1", "out"] : [];
    case "hit": return d.result === "HR" ? [] : ([...(["1", "2", "3"] as Dest[]).slice(Number((d.result ?? "H1").slice(1)) - 1), "home", "out"] as Dest[]);
    default: return [];
  }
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
  // 「その他」の打席は、打者の行き先で結果を持つ(塁に出た=CI / アウト=OUT)
  const other = d?.kind === "other";
  const dResult: ResultCode = !d ? null : other ? (moves.some((x) => x.from === null && x.to === "out") ? "OUT" : "CI") : d.result;
  const outByResult = dResult === "OUT" || dResult === "K" || dResult === "SH";
  // 犠牲フライ: 飛球(ライナー・邪飛を含む)で打者アウト、無死か一死で、塁上の走者が生還した打席。
  // 画面では「飛球＋走者を本塁へ」と入れるだけでよく、結果は凡打(OUT)でなく犠飛(SF)として記録する(打数に数えない・打点が付く)
  // ゴロで打者がアウトにならず塁に出た打席。見たまま(ゴロ・打者の行き先・誰の失策か)を入れれば、種類はここで決める:
  //  失策がある → 失策で出塁(誰の失策かは errors に持つ。打球を処理した野手とは限らない) / 失策が無い → 野選
  const groundSafe = !!d && d.kind === "ground" && d.result === "OUT" && moves.some((x) => x.from === null && x.to !== "out");
  const onError = groundSafe && d!.errors.length > 0;
  const fieldersChoice = groundSafe && !onError;
  const sacFly = !!d && d.kind === "fly" && d.result === "OUT" && board.outs < 2
    && moves.some((x) => x.from === null && x.to === "out") && moves.some((x) => x.from !== null && x.to === "home");
  const result: ResultCode = !d ? "INC" : sacFly ? "SF" : onError ? "E" : fieldersChoice ? "FC" : dResult;
  // 打者はアウト(凡打・犠打)だが失策があった打席での生還は、失策によるものとして記録する(打点なし)。
  // 失策出塁(E)は結果そのものが失策＝生還は失策による。安打の打席は、安打で還ったものとして扱う(失策で還った走者は特記で補う)
  const errorRuns = !!d && d.errors.length > 0 && (result === "OUT" || result === "SH");
  // 振り逃げで塁に出た打者には、原因(暴投・捕逸)を移動の理由として書く(集計が暴投を投手に数える。AIへのノートにも出る)
  const droppedReason = d?.result === "K" && d.droppedK && d.droppedBy ? DROPPED_REASON[d.droppedBy] : null;
  const wire = (x: Move): BaserunMove =>
    errorRuns && x.to === "home" ? { ...toWire(x), reason: ERROR_REASON }
    : droppedReason && x.from === null && x.to !== "out" ? { ...toWire(x), reason: droppedReason }
    : toWire(x);
  const batterBase: Record<string, string> = { H1: "2", H2: "3", H3: "home", E: "2", BB: "2", HBP: "2" }; // 結果どおりの塁の、1つ先
  const outs: FieldingOut[] = moves
    .filter((m) => m.to === "out")
    .map((m) => {
      const rid = m.from === null ? null : m.runner_id;
      // 出塁した打者の走塁死: 結果どおりの塁の1つ先でタッチアウト、として記録する(どの塁かは画面では入れられない)
      if (m.from === null && !outByResult) return { at: batterBase[dResult ?? ""] ?? "2", type: "tag", runner_id: rid };
      if (m.from === null && dResult === "K") return { at: "K", type: "catch", runner_id: rid };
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
    result: d ? result : "INC",
    complete: !!d,
    runs: [],
    fielding: droppedOut
      ? { hit_to: null, hit_type: "K", sequence: ["2", "3"], outs: [{ at: "1", type: "force", runner_id: null }], errors: [] }
      : d && (d.hitTo || d.sequence.length || d.errors.length)
      ? { hit_to: d.hitTo, hit_type: d.hitType, sequence: d.sequence, outs, errors: d.errors }
      : null,
    baserunning_during: during,
    // 打者アウトは、結果そのものがアウトの打席では書かない(結果が表す)。出塁した打者の走塁死は書く(既存の記録と同じ)
    baserunning_after: moves.filter((m) => m.to !== "stay" && !(m.from === null && m.to === "out" && outByResult)).sort(leadFirst).map(wire),
    ...(d?.droppedK ? { dropped_third_strike: true } : {}),
    ...(d?.intentional ? { intentional: true } : {}),
    note: other ? OTHER_NOTE : d?.foul ? "ファウルフライ" : null,
    ...(d && (d.memo.trim() || d.unclear) ? { annotations: [
      ...(d.memo.trim() ? [{ type: "other" as const, detail: d.memo.trim(), source: "manual" as const }] : []),
      ...(d.unclear ? [{ type: "unclear" as const, detail: UNCLEAR_DETAIL, source: "manual" as const }] : []),
    ] } : {}),
  };
  return { ...pa, runs: deriveRuns(toRunners(board.runners), pa) };
}

// ---- 打席中イベント ----
// OTHER=その他(投球の合間の走塁妨害など、決まった種類に入らない出来事。走者の行き先と特記で表す)
export type DuringEvent = "SB" | "CS" | "PO" | "WP" | "PB" | "BK" | "OTHER";
export const DURING_LABEL: Record<DuringEvent, string> = { SB: "盗塁", CS: "盗塁死", PO: "牽制死", WP: "暴投", PB: "捕逸", BK: "ボーク", OTHER: "その他" };
const needsRunner = (e: DuringEvent) => e === "SB" || e === "CS" || e === "PO";

/** 打席中イベントの下書き。全走者を並べ、イベントの既定の動きを入れる(対象外の走者はそのまま) */
export function makeDuringDraft(board: Board, ev: DuringEvent, base: Base | null): Draft {
  const d = emptyDraft("during", null, {});
  d.event = ev;
  d.triggerBase = base;
  d.moves = runnerMoves(board, "none").map((m) => {
    if (needsRunner(ev)) return m.from === base ? { ...m, to: ev === "SB" ? next(base!, 1) : "out" } : m;
    return ev === "OTHER" ? m : { ...m, to: next(m.from!, 1) }; // その他は、誰も動かない候補(動いた走者を押して置く)
  });
  return d;
}

/** 打席中イベントの記録(動いた走者だけ)。動いた走者がいなければ null */
export function buildDuring(d: Draft): BaserunDuring | null {
  const moves = d.moves.filter((m) => m.to !== "stay");
  if (!d.event || !moves.length) return null;
  return { event: d.event, trigger_base: d.triggerBase ?? null, runners: [...moves].sort(leadFirst).map(toWire), note: d.memo.trim() || null };
}

/**
 * 記録済みの打席中イベントを下書きに戻す(確定済みの出来事を直すため)。board はその出来事の直前の盤面。
 * 盤面にいる全走者を並べ、記録にある走者はその行き先、無い走者は「そのまま」にする。
 */
export function duringToDraft(rec: BaserunDuring, board: Board): Draft {
  const d = emptyDraft("during", null, {});
  d.event = rec.event as DuringEvent;
  d.triggerBase = (rec.trigger_base as Base | null | undefined) ?? null;
  d.memo = rec.note ?? "";
  d.moves = runnerMoves(board, "none").map((mv) => {
    const x = (rec.runners ?? []).find((r) => r.runner_id === mv.runner_id && r.from === mv.from);
    return x ? { ...mv, to: x.to as Dest } : mv;
  });
  return d;
}

/**
 * 打席中の出来事を差し替えた打席。得点を導出し直す(出来事での生還が増減するため)。
 * board はその打席の打席中の出来事(差し替え後)を適用した盤面＝buildPA と同じ基準。
 * 打席の結果と打席後の走者の動きは変えない(食い違いは既存の検査が要確認として示す)。
 */
export function withDuring(pa: PlateAppearance, during: BaserunDuring[], board: Board): PlateAppearance {
  const next = { ...pa, baserunning_during: during };
  return { ...next, runs: deriveRuns(toRunners(board.runners), next) };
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
    pa.note === OTHER_NOTE ? "other"
    : pa.result === "SF" ? "fly" // 犠牲フライは「飛球＋走者が生還」として開く(buildPA が犠飛に戻す)
    : pa.result === "FC" || pa.result === "E" ? "ground" // 野選・失策出塁は「ゴロ＋打者が塁に出た(＋失策)」として開く(buildPA が戻す)
    : pa.result === "OUT" ? (f?.hit_type === "G" ? "ground" : "fly")
    : pa.result === "H1" || pa.result === "H2" || pa.result === "H3" || pa.result === "HR" ? "hit"
    : pa.result === "K" ? "K"
    : pa.result === "BB" || pa.result === "HBP" ? pa.result
    : pa.result === "SH" ? "SH"
    : "ground";
  // 振り逃げは、印が無くても記録の形(三振の打者が塁に進んだ)から判断する(AI集計の記録には印が無い)
  const d = emptyDraft(kind, f?.hit_to ?? null, { droppedK: !!pa.dropped_third_strike || isDroppedK(pa), intentional: !!pa.intentional });
  d.result = pa.result === "SF" || pa.result === "FC" || pa.result === "E" ? "OUT" : pa.result;
  d.hitType = (f?.hit_type === "G" || f?.hit_type === "L" ? f.hit_type : f?.hit_type ? "F" : null);
  d.foul = pa.note === "ファウルフライ";
  d.sequence = [...(f?.sequence ?? [])];
  d.memo = (pa.annotations ?? []).filter((a) => a.type === "other" && a.source === "manual").map((a) => a.detail).join("\n");
  d.unclear = (pa.annotations ?? []).some((a) => a.type === "unclear" && a.source === "manual");
  d.errors = (f?.errors ?? []).map((e) => ({ pos: String(e.pos), type: e.type }));
  const after = pa.baserunning_after ?? [];
  const batterMove = after.find((m) => m.from === null);
  d.droppedBy = pa.result === "K" && d.droppedK ? (batterMove?.reason === DROPPED_REASON.WP ? "WP" : batterMove?.reason === DROPPED_REASON.PB ? "PB" : null) : null;
  d.moves = [
    { runner_id: board.batter, from: null, to: (batterMove?.to as Dest) ?? (STD_DEST[pa.result ?? ""] ?? "out") }, // SF は表に無い＝打者アウト
    ...BASES.filter((b) => board.runners[b]).map((b) => {
      const m = after.find((x) => x.runner_id === board.runners[b] && x.from === b);
      return { runner_id: board.runners[b]!, from: b, to: (m?.to as Dest) ?? "stay" };
    }),
  ];
  return d;
}
