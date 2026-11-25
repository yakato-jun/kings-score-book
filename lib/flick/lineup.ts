// 自軍のオーダー(打順・守備位置)。既存の lineup_snapshots の形に合わせる:
// 打撃のみ(全員打ちの追加打者・DH)= position "DH" / 打順に入らない守備(DH 時の投手など)= order null。
// 試合前の変更はスタメン(1版目)を直し、試合中の変更は「次の打席の前から有効」な版として積む。
import type { Half, Participant, PlateAppearance, PositionId } from "../types/v2";

export interface OrderEntry { player_id: string; order: number | null; position_id: PositionId }
export interface LineupVersion {
  effective_from: { inning: number; half: Half; before_order: number | null };
  entries: OrderEntry[];
  reason: string;
}

/** 選手マスタの1人(入力画面で選べる選手) */
export interface MasterPlayer { id: string; name: string; type?: string }

export const FIELD_POSITIONS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

/** この画面で新しく加えるマスタ選手の参加者ID(試合ローカル) */
export const rosterPid = (masterId: string) => `r-${masterId}`;

/** マスタ選手の参加者ID。試合に既にいればその参加者、いなければ新しく加えるときのID */
export function pidOfMaster(participants: Participant[], masterId: string): string {
  return participants.find((p) => p.link.kind === "roster" && p.link.player_id === masterId)?.id ?? rosterPid(masterId);
}

export function rosterParticipant(masterId: string): Participant {
  return { id: rosterPid(masterId), link: { kind: "roster", player_id: masterId } };
}

/**
 * 確認してほしい点: 守備位置 1〜9 の空き。
 * 空きがあっても止めない: 代打を出した直後など、次の守備まで位置が決まらない場面がある。
 */
export function lineupWarnings(entries: OrderEntry[]): string[] {
  return FIELD_POSITIONS.filter((p) => !entries.some((e) => e.position_id === p)).map((p) => `守備位置 ${p} が空いています`);
}

/** 打順を 1.. の連番に振り直す(行の並び順どおり) */
export function renumber(entries: OrderEntry[]): OrderEntry[] {
  let n = 0;
  return entries.map((e) => (e.order == null ? e : { ...e, order: ++n }));
}

/** 前の版との違いから変更の種類を決める(既存データの reason に合わせる) */
export function changeReason(prev: OrderEntry[], next: OrderEntry[]): string {
  const ids = (es: OrderEntry[]) => es.map((e) => e.player_id).sort().join(",");
  if (ids(prev) !== ids(next)) return "substitution";
  const ord = (es: OrderEntry[]) => es.filter((e) => e.order != null).sort((a, b) => a.order! - b.order!).map((e) => e.player_id).join(",");
  if (ord(prev) !== ord(next)) return "batting_order_change";
  return "defensive_change";
}

// ── 版の書き換え(スタメンの編集・過去の選手交代の編集と削除) ──────────────────────────
// 版は「その時点のオーダー全体」で持つ。途中の版を書き換えるときは、あとの版を「前の版からの変更」として取り出し、
// 書き換えた版の上にかけ直す(スタメンを編集しても、あとの選手交代はそのまま残る)。

/** 前の版からの変更1件 */
export type LineupChange =
  | { kind: "sub"; out: string; in: string; position_id: PositionId } // 交代(入る選手は、退く選手の打順を引き継ぐ)
  | { kind: "pos"; player_id: string; position_id: PositionId } // 守備位置の変更
  | { kind: "join"; player_id: string; batting: boolean; position_id: PositionId } // 追加で出場(打順の最後)
  | { kind: "leave"; player_id: string } // 退く(代わりの選手なし)
  | { kind: "order"; batting: string[]; fieldOnly: string[] }; // 打順の変更(打順の並びと、打順に入らない選手)

const battingIds = (es: OrderEntry[]) => es.filter((e) => e.order != null).sort((a, b) => a.order! - b.order!).map((e) => e.player_id);

/** 前の版から次の版への変更を取り出す */
export function diffLineup(prev: OrderEntry[], next: OrderEntry[]): LineupChange[] {
  const inPrev = new Map(prev.map((e) => [e.player_id, e])), inNext = new Map(next.map((e) => [e.player_id, e]));
  const outs = prev.filter((e) => !inNext.has(e.player_id));
  const changes: LineupChange[] = [];
  const paired = new Set<string>();
  for (const e of next) {
    if (inPrev.has(e.player_id)) continue;
    // 同じ打順(打順なし同士なら同じ守備位置)の退く選手がいれば、その選手との交代
    const out = outs.find((o) => !paired.has(o.player_id) && (e.order != null ? o.order === e.order : o.order == null && o.position_id === e.position_id));
    if (out) { paired.add(out.player_id); changes.push({ kind: "sub", out: out.player_id, in: e.player_id, position_id: e.position_id }); }
    else changes.push({ kind: "join", player_id: e.player_id, batting: e.order != null, position_id: e.position_id });
  }
  for (const o of outs) if (!paired.has(o.player_id)) changes.push({ kind: "leave", player_id: o.player_id });
  for (const e of next) { const p = inPrev.get(e.player_id); if (p && p.position_id !== e.position_id) changes.push({ kind: "pos", player_id: e.player_id, position_id: e.position_id }); }
  // 交代・出場・退くをかけたあとの打順と違えば、打順の変更
  const mid = applyChanges(prev, changes);
  if (battingIds(mid).join() !== battingIds(next).join() || mid.filter((e) => e.order == null).length !== next.filter((e) => e.order == null).length) {
    changes.push({ kind: "order", batting: battingIds(next), fieldOnly: next.filter((e) => e.order == null).map((e) => e.player_id) });
  }
  return changes;
}

/** 変更をオーダーにかける。相手の選手がいない変更(書き換えで成り立たなくなったもの)は、かけずに飛ばす */
export function applyChanges(base: OrderEntry[], changes: LineupChange[]): OrderEntry[] {
  let es = base.map((e) => ({ ...e }));
  const has = (id: string) => es.some((e) => e.player_id === id);
  for (const c of changes) {
    if (c.kind === "sub") { if (has(c.out) && !has(c.in)) es = es.map((e) => (e.player_id === c.out ? { ...e, player_id: c.in, position_id: c.position_id } : e)); }
    else if (c.kind === "pos") es = es.map((e) => (e.player_id === c.player_id ? { ...e, position_id: c.position_id } : e));
    else if (c.kind === "join") { if (!has(c.player_id)) es.push({ player_id: c.player_id, order: c.batting ? 99 : null, position_id: c.position_id }); }
    else if (c.kind === "leave") es = es.filter((e) => e.player_id !== c.player_id);
    else {
      const rank = (id: string) => { const i = c.batting.indexOf(id); return i >= 0 ? i : c.batting.length + 1; };
      const fo = new Set(c.fieldOnly);
      const bat = es.filter((e) => !fo.has(e.player_id) && (e.order != null || c.batting.includes(e.player_id)));
      const rest = es.filter((e) => !bat.includes(e));
      es = [...[...bat].sort((a, b) => rank(a.player_id) - rank(b.player_id) || (a.order ?? 99) - (b.order ?? 99)).map((e) => ({ ...e, order: 1 })), ...rest.map((e) => ({ ...e, order: null }))];
    }
  }
  const bat = es.filter((e) => e.order != null).sort((a, b) => a.order! - b.order!), fld = es.filter((e) => e.order == null);
  return renumber([...bat, ...fld]);
}

/**
 * 版を1つ書き換える(entries=新しい中身 / null=その版を消す。1版目=スタメンは消せない)。
 * あとの版は、前の版からの変更としてかけ直す。かけ直した結果、前の版と同じになった版は消える。
 */
export function reviseLineups(lineups: LineupVersion[], index: number, entries: OrderEntry[] | null): LineupVersion[] {
  if (index < 0 || index >= lineups.length || (index === 0 && entries === null)) return lineups;
  const diffs = lineups.map((v, i) => (i === 0 ? [] : diffLineup(lineups[i - 1].entries, v.entries)));
  const out: LineupVersion[] = [];
  lineups.forEach((v, i) => {
    if (i < index) { out.push(v); return; }
    if (i === 0) { out.push({ ...v, entries: entries! }); return; }
    const prev = out.at(-1)!.entries;
    if (i === index && entries === null) return;
    const next = i === index ? entries! : applyChanges(prev, diffs[i]);
    if (diffLineup(prev, next).length) out.push({ ...v, entries: next, reason: changeReason(prev, next) });
  });
  return out;
}

const halfRank = (h: Half) => (h === "top" ? 0 : 1);
/** その打席の時点で有効な版(回・表裏・打席番号で決まる) */
export function versionAt(lineups: LineupVersion[], at: { inning: number; half: Half; order: number }): LineupVersion | undefined {
  const pos = (i: number, h: Half, o: number) => i * 1000 + halfRank(h) * 500 + o;
  const t = pos(at.inning, at.half, at.order);
  let best = lineups[0];
  for (const v of lineups.slice(1)) if (pos(v.effective_from.inning, v.effective_from.half, v.effective_from.before_order ?? 0) <= t) best = v;
  return best;
}

/**
 * オーダーの版を書き換えたときの、選手の読み替え(打順の同じ位置にいた選手 → いまその位置にいる選手)。
 * 入力済みの打席は「打順の何番目が打ったか」で入れているので、打者・走者・得点者をこの読み替えで付け替える。
 */
export function playerRemap(before: LineupVersion[], after: LineupVersion[], at: { inning: number; half: Half; order: number }): Map<string, string> {
  const a = versionAt(before, at)?.entries ?? [], b = versionAt(after, at)?.entries ?? [];
  const m = new Map<string, string>();
  for (const e of a) { if (e.order == null) continue; const n = b.find((x) => x.order === e.order); if (n && n.player_id !== e.player_id) m.set(e.player_id, n.player_id); }
  return m;
}

const POS_WORD: Record<string, string> = { "1": "投", "2": "捕", "3": "一", "4": "二", "5": "三", "6": "遊", "7": "左", "8": "中", "9": "右", DH: "指" };
export const posWord = (p: PositionId | null) => (p == null ? "―" : POS_WORD[String(p)] ?? String(p));

/** 版の変更を、読める文にする。例「選手交代　5番 田中 → 佐藤（一）」「守備変更　伊藤 二 → 遊」 */
export function describeChanges(prev: OrderEntry[], next: OrderEntry[], nameOf: (id: string) => string): string[] {
  const was = new Map(prev.map((e) => [e.player_id, e]));
  return diffLineup(prev, next).map((c) => {
    if (c.kind === "sub") { const o = was.get(c.out); return `選手交代　${o?.order != null ? `${o.order}番 ` : ""}${nameOf(c.out)} → ${nameOf(c.in)}（${posWord(c.position_id)}）`; }
    if (c.kind === "pos") return `守備変更　${nameOf(c.player_id)} ${posWord(was.get(c.player_id)?.position_id ?? null)} → ${posWord(c.position_id)}`;
    if (c.kind === "join") return `出場　${nameOf(c.player_id)}（${posWord(c.position_id)}）`;
    if (c.kind === "leave") return `退く　${nameOf(c.player_id)}`;
    return `打順変更　${c.batting.map((id, i) => `${i + 1}番 ${nameOf(id)}`).join("、")}`;
  });
}

/** 打席の中の選手(打者・走者・得点者・代走)を読み替える */
export function remapPA(pa: PlateAppearance, m: Map<string, string>): PlateAppearance {
  if (!m.size) return pa;
  const id = <T extends string | null | undefined>(v: T): T => ((v != null && m.get(v)) || v) as T;
  const moves = <M extends { runner_id: string | null }>(ms?: M[]) => ms?.map((x) => ({ ...x, runner_id: id(x.runner_id) }));
  return {
    ...pa,
    batter_id: id(pa.batter_id),
    baserunning_after: moves(pa.baserunning_after) ?? pa.baserunning_after,
    ...(pa.baserunning_during ? { baserunning_during: pa.baserunning_during.map((ev) => ({ ...ev, runners: moves(ev.runners) ?? ev.runners })) } : {}),
    runs: pa.runs.map((r) => ({ ...r, runner_id: id(r.runner_id) })),
    ...(pa.pinch_runner ? { pinch_runner: { ...pa.pinch_runner, runner_id: id(pa.pinch_runner.runner_id), replaced_id: id(pa.pinch_runner.replaced_id) } } : {}),
    ...(pa.fielding?.outs ? { fielding: { ...pa.fielding, outs: pa.fielding.outs.map((o) => ("runner_id" in o && o.runner_id ? { ...o, runner_id: id(o.runner_id) } : o)) } } : {}),
  };
}
