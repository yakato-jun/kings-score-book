/**
 * 試合ごとの入力ノート(集計の元テキスト=正本)。自動保存で途中ロストを防ぐ・共有もする。
 * 「ノート=正本／下書き=導出」。これがあるから「編集点以降を再集計」(部分リビルド)ができる。
 */
import type { Filter } from "mongodb";
import { getDb } from "./mongo";
import type { FlickInput } from "../flick/input";

const COL = "game_notes";
// flick=フリック入力の構造化情報(ノートの手前の入力)。ノートと同じ文書に置く＝公開(clearNote)で一緒に消え、下書きの破棄では残る。
// flick_rev=構造化情報の版(保存のたびに1つ進む)。古い画面からの保存で新しい内容を上書きしないための照合に使う。
interface NoteDoc { game_id: string; text: string; updated_at: string; flick?: FlickInput | null; flick_rev?: number }

export async function loadNote(gameId: string): Promise<string> {
  const db = await getDb();
  const d = await db.collection<NoteDoc>(COL).findOne({ game_id: gameId }, { projection: { _id: 0 } });
  return d?.text ?? "";
}

export async function saveNote(gameId: string, text: string, nowISO: string): Promise<void> {
  const db = await getDb();
  await db.collection<NoteDoc>(COL).updateOne({ game_id: gameId }, { $set: { text, updated_at: nowISO } }, { upsert: true });
}

/** フリック入力の構造化情報と、その版(まだ保存が無ければ 0) */
export async function loadFlick(gameId: string): Promise<{ input: FlickInput | null; rev: number }> {
  const db = await getDb();
  const d = await db.collection<NoteDoc>(COL).findOne({ game_id: gameId }, { projection: { _id: 0, flick: 1, flick_rev: 1 } });
  return { input: d?.flick ?? null, rev: d?.flick_rev ?? 0 };
}

/**
 * 構造化情報を保存する。rev=この内容の元になった版(読み込んだとき、または前回の保存で受け取った版)。
 * 保存先の版が rev と同じときだけ保存して、新しい版を返す。違っていれば保存せず null を返す
 * (＝ほかの画面が先に保存している。古い画面の内容で上書きしない)。
 */
export async function saveFlickInput(gameId: string, flick: FlickInput, rev: number, nowISO: string): Promise<number | null> {
  const db = await getDb();
  const col = db.collection<NoteDoc>(COL);
  // 版 0 は「版がまだ無い」(欄が無い文書を含む)
  const match = (rev === 0 ? { game_id: gameId, flick_rev: { $in: [null, 0] } } : { game_id: gameId, flick_rev: rev }) as Filter<NoteDoc>;
  const r = await col.updateOne(match, { $set: { flick, flick_rev: rev + 1, updated_at: nowISO } });
  if (r.matchedCount) return rev + 1;
  if (rev === 0 && (await col.countDocuments({ game_id: gameId }, { limit: 1 })) === 0) {
    await col.insertOne({ game_id: gameId, text: "", flick, flick_rev: 1, updated_at: nowISO });
    return 1;
  }
  return null;
}

/** 編集中ノートを消す(下書き破棄 / publishでの新ソース開始)。確定済みノートは publish版の input に凍結済み。 */
export async function clearNote(gameId: string): Promise<void> {
  const db = await getDb();
  await db.collection<NoteDoc>(COL).deleteOne({ game_id: gameId });
}
