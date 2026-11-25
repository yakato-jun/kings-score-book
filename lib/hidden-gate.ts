/**
 * 非公開の試合の中身を見るための仮パスワード(暫定)。
 * 管理者ログインなどの機能ができるまでのつなぎ＝パスワードはここに直書きする(サイト全体のパスワードとは別)。
 * cookie の値はパスワードのハッシュ＝パスワードを変えると、通過済みの端末も入り直しになる。
 */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { passwordToken } from "./auth";
import { isHiddenGame } from "./db/hidden";

export const HIDDEN_PASSWORD = "hoge1234";
export const HIDDEN_COOKIE = "kings-hidden";
export const HIDDEN_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30日

export const hiddenToken = () => passwordToken(`hidden:${HIDDEN_PASSWORD}`);

/**
 * 非公開の試合で、仮パスワードをまだ通っていなければ、パスワード入力へ送る(next=通過後に戻る先)。
 * 試合の中身を読む各ページ(と、データを読むレイアウト)の先頭で呼ぶ。上位のレイアウトで止めるだけでは、
 * 下のページは描画されて応答に載ってしまう。
 */
export async function requireHiddenAccess(gameId: string, next: string): Promise<void> {
  if (!(await isHiddenGame(gameId))) return;
  if (await hasHiddenAccess()) return;
  redirect(`/hidden?next=${encodeURIComponent(next)}`);
}

/** この端末が仮パスワードを通過済みか */
export async function hasHiddenAccess(): Promise<boolean> {
  const token = (await cookies()).get(HIDDEN_COOKIE)?.value;
  return !!token && token === (await hiddenToken());
}
