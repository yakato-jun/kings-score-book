// 入力中の試合データ(GameDoc)。下敷きの試合に、画面の全体(打席の並び・オーダーの版・参加者)を載せて組み、
// 既存の表示部品(BoxScore / PlayByPlay)と盤面の導出へ渡す。保存用ではない(保存は構造化情報＝lib/flick/input)。
// 相手は打順位置のみ(o1..o9)。自軍が守る半イニングの新しい打席には、その時点の投手・捕手を付ける。
import type { GameDoc, Half, LineupSnapshot } from "../types/v2";
import { effectiveSnapshot } from "../agg";
import { baseSnapshots, versionOf, type Core, type HomeAway } from "./input";
import type { LineupVersion } from "./lineup";

const TEAM = "N-KINGS";

/** 自軍が攻撃する表裏(先攻=表)。未設定は先攻として扱う */
export const ownHalfOf = (homeAway: HomeAway): Half => (homeAway === "home" ? "bottom" : "top");

function snapshotOf(gameId: string, v: LineupVersion, seq: number): LineupSnapshot {
  return {
    game_id: gameId,
    team: TEAM,
    snapshot_id: `${gameId}-NK-${String(seq).padStart(2, "0")}`,
    seq,
    effective_from: v.effective_from,
    empty_slot_policy: "skip",
    roster: v.entries.map((e) => ({ player_id: e.player_id, fielding_team: TEAM, status: "active" })),
    lineup: v.entries.map((e) => ({ order: e.order, player_id: e.player_id, position_id: e.position_id, automatic_out: false })),
    reason: v.reason,
  };
}

export function flickGameDoc(base: GameDoc, core: Core): GameDoc {
  const baseSnaps = baseSnapshots(base);
  // 下敷きから変えていない版は、下敷きのスナップショットをそのまま使う(載せていない情報を落とさない)
  const snaps = core.lineups.map((v, seq) =>
    baseSnaps[seq] && JSON.stringify(versionOf(baseSnaps[seq])) === JSON.stringify(v) ? baseSnaps[seq] : snapshotOf(base.game.id, v, seq));
  const own = ownHalfOf(core.homeAway);
  const fielderAt = (pa: { inning: number; half: Half; order: number }, pos: string) =>
    effectiveSnapshot(snaps, pa.inning, pa.half, pa.order)?.lineup.find((e) => e.position_id === pos)?.player_id ?? null;
  return {
    ...base,
    game: { ...base.game, home_away: core.homeAway },
    participants: core.participants,
    lineup_snapshots: snaps,
    plate_appearances: core.pas.map((pa) =>
      pa.half !== own && pa.pitcher_id === undefined ? { ...pa, pitcher_id: fielderAt(pa, "1"), catcher_id: fielderAt(pa, "2") } : pa),
  };
}
