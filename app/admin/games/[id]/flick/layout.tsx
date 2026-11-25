import { GameFlick } from "@/components/flick/GameFlick";
import { requireHiddenAccess } from "@/lib/hidden-gate";

export const dynamic = "force-dynamic";

/**
 * 「フリック入力」タブ。自由文のノートに書いていた内容(オーダーと打席)を、画面の操作で定型の形に入力する。
 * 下敷き=公開版の試合(未公開ならメタだけの空の試合)。入力した構造化情報はノートと同じ保存先に置く。
 *
 * ★ここ(layout)では試合のデータを読まない。layout の描画結果はブラウザ側で使い回されるため、ここで読んだ
 *   保存済みの内容を渡すと、タブを移って戻ったときに古い内容で画面が作られる。データは GameFlick が
 *   画面を開くたびに /api/flick から取る。
 */
export default async function FlickLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireHiddenAccess(id, `/admin/games/${id}/flick`); // 非公開の試合は仮パスワードが要る(中身は /api/flick 側でも止める)
  return <GameFlick gameId={id}>{children}</GameFlick>;
}
