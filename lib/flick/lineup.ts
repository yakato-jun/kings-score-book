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
