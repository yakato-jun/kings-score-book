// フリック入力の構造化情報。ノート1回分に対応する(ノートの手前にある入力の正本)。
// 中身は「下敷きの試合(公開版。未公開ならメタだけの空の試合)に対して、直した分・足した分」だけ。
// 画面では 下敷き＋構造化情報 を重ねた全体(Core)を扱い、保存・ノート化のときに差分へ戻す。
import type { BaserunDuring, GameDoc, LineupSnapshot, Participant, PlateAppearance, PositionId } from "../types/v2";
import type { LineupVersion, OrderEntry } from "./lineup";

export type HomeAway = "home" | "away" | null;

/** 画面で扱う全体(下敷き＋構造化情報) */
export interface Core {
  homeAway: HomeAway;
  pas: PlateAppearance[];
  lineups: LineupVersion[]; // 自軍オーダーの版(1版目=スタメン)
  participants: Participant[];
  during: BaserunDuring[]; // 次の打席でここまでに起きた打席中イベント(打席の確定時にその打席へ入る)
}

/** 保存する構造化情報(差分) */
export interface FlickInput {
  home_away?: "home" | "away"; // 下敷きと違うときだけ
  pas: PlateAppearance[]; // 足した打席・直した打席(直した打席は 回/表裏/打席番号 が下敷きと同じ)
  lineups: LineupVersion[]; // 足した・直したオーダーの版
  participants: Participant[]; // 足した参加者
  during: BaserunDuring[];
}

export const paKey = (p: { inning: number; half: string; order: number }) => `${p.inning}:${p.half}:${p.order}`;
const efKey = (v: LineupVersion) => `${v.effective_from.inning}:${v.effective_from.half}:${v.effective_from.before_order ?? 0}`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const FIELD = /^([1-9]|DH)$/;

/** 下敷きのスナップショット(版の順) */
export function baseSnapshots(base: GameDoc): LineupSnapshot[] {
  return [...(base.lineup_snapshots ?? [])].sort((a, b) => a.seq - b.seq);
}

/**
 * スナップショットを画面のオーダーの版にする。打順にも守備(1〜9/DH)にも入っていない人(退いた人。
 * 既存データでは守備位置「ベンチ」や null で残る)は載せない。打順だけある人の守備位置は null。並びは打順の順。
 */
export function versionOf(snap: LineupSnapshot): LineupVersion {
  const entries: OrderEntry[] = snap.lineup
    .map((l) => ({ player_id: l.player_id, order: l.order, position_id: (FIELD.test(String(l.position_id)) ? l.position_id : null) as PositionId }))
    .filter((e) => e.order != null || e.position_id != null)
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity)); // 打順の順、打順なし(守備のみ)は後ろ
  return { effective_from: snap.effective_from, entries, reason: snap.reason ?? "" };
}

/** 下敷きだけの全体(構造化情報が空のとき) */
export function coreOfBase(base: GameDoc): Core {
  return {
    homeAway: base.game.home_away ?? null,
    pas: base.plate_appearances,
    lineups: baseSnapshots(base).map(versionOf),
    participants: base.participants ?? [],
    during: [],
  };
}

/** 下敷きに構造化情報を重ねる */
export function applyInput(base: GameDoc, input: FlickInput | null): Core {
  const core = coreOfBase(base);
  if (!input) return core;
  const edited = new Map(input.pas.map((p) => [paKey(p), p]));
  const baseKeys = new Set(core.pas.map(paKey));
  const pas = [...core.pas.map((p) => edited.get(paKey(p)) ?? p), ...input.pas.filter((p) => !baseKeys.has(paKey(p)))];
  const lineups = [...core.lineups];
  for (const v of input.lineups) {
    const i = v.reason === "start" ? (lineups.length ? 0 : -1) : lineups.findIndex((x, k) => k > 0 && efKey(x) === efKey(v));
    if (i >= 0) lineups[i] = v; else lineups.push(v);
  }
  const ids = new Set(core.participants.map((p) => p.id));
  return {
    homeAway: input.home_away ?? core.homeAway,
    pas, lineups,
    participants: [...core.participants, ...input.participants.filter((p) => !ids.has(p.id))],
    during: input.during ?? [],
  };
}

/** 全体から、下敷きに対して直した分・足した分だけを取り出す */
export function inputOf(base: GameDoc, core: Core): FlickInput {
  const b = coreOfBase(base);
  const basePA = new Map(b.pas.map((p) => [paKey(p), p]));
  const ids = new Set(b.participants.map((p) => p.id));
  return {
    ...(core.homeAway && core.homeAway !== b.homeAway ? { home_away: core.homeAway } : {}),
    pas: core.pas.filter((p) => !same(basePA.get(paKey(p)), p)),
    lineups: core.lineups.filter((v) => !b.lineups.some((x) => same(x, v))),
    participants: core.participants.filter((p) => !ids.has(p.id)),
    during: core.during,
  };
}

/** 集計に渡す中身があるか(打席中イベントだけ=打席が未確定、は中身なしと数える) */
export function hasChanges(input: FlickInput): boolean {
  return !!input.home_away || input.pas.length > 0 || input.lineups.length > 0;
}
