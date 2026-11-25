// 自軍のオーダー(打順・守備位置)。既存の lineup_snapshots の形に合わせる:
// 打撃のみ(全員打ちの追加打者・DH)= position "DH" / 打順に入らない守備(DH 時の投手など)= order null。
// 試合前の変更はスタメン(1版目)を直し、試合中の変更は「次の打席の前から有効」な版として積む。
import type { Half, Participant, PositionId } from "../types/v2";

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

/** マスタにいない助っ人を新しく加えるときの参加者ID(試合の中で空いている番号) */
export function nextGuestId(participants: Participant[]): string {
  const ids = new Set(participants.map((p) => p.id));
  let n = 1;
  while (ids.has(`g${n}`)) n++;
  return `g${n}`;
}

export function rosterParticipant(masterId: string): Participant {
  return { id: rosterPid(masterId), link: { kind: "roster", player_id: masterId } };
}

/** 反映前の検査(これがあると反映できない): 同じ守備位置に2人以上・同じ選手の重複・打順に誰もいない */
export function lineupProblems(entries: OrderEntry[]): string[] {
  const out: string[] = [];
  for (const p of FIELD_POSITIONS) {
    const n = entries.filter((e) => e.position_id === p).length;
    if (n > 1) out.push(`守備位置 ${p} に ${n} 人います`);
  }
  const ids = entries.map((e) => e.player_id);
  if (new Set(ids).size !== ids.length) out.push("同じ選手が2回入っています");
  if (!entries.some((e) => e.order != null)) out.push("打順に入っている選手がいません");
  return out;
}

/**
 * 反映はできるが、確認してほしい点: 守備位置 1〜9 の空き。
 * 空きは止めない: 代打を出した直後など、次の守備まで位置が決まらない場面がある。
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
