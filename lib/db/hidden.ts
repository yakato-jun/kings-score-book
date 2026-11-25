/**
 * 非公開の試合の印。印がある試合は、公開側の試合一覧・シーズン成績・通算の計算に出さない(管理画面には出す)。
 * 試合データ(版・下書き)の外に持つ＝メタの更新やAI集計の全置換で消えず、版と無関係に切り替えられる。
 */
import { getDb } from "./mongo";

const COL = "hidden_games";
interface HiddenDoc { game_id: string; updated_at: string }

export async function hiddenGameIds(): Promise<Set<string>> {
  const db = await getDb();
  const ds = await db.collection<HiddenDoc>(COL).find({}, { projection: { _id: 0, game_id: 1 } }).toArray();
  return new Set(ds.map((d) => d.game_id));
}

export async function isHiddenGame(gameId: string): Promise<boolean> {
  const db = await getDb();
  return (await db.collection<HiddenDoc>(COL).countDocuments({ game_id: gameId }, { limit: 1 })) > 0;
}

export async function setGameHidden(gameId: string, hidden: boolean): Promise<void> {
  const db = await getDb();
  if (hidden) await db.collection<HiddenDoc>(COL).updateOne({ game_id: gameId }, { $set: { updated_at: new Date().toISOString() } }, { upsert: true });
  else await db.collection<HiddenDoc>(COL).deleteOne({ game_id: gameId });
}
