import { notFound } from "next/navigation";
import { GameFlick } from "@/components/flick/GameFlick";
import { loadGame } from "@/lib/db/games";
import { loadFlickInput } from "@/lib/db/notes";
import { loadPlayerList } from "@/lib/db/players";
import { requireHiddenAccess } from "@/lib/hidden-gate";

export const dynamic = "force-dynamic";

/**
 * 「フリック入力」タブ。自由文のノートに書いていた内容(オーダーと打席)を、画面の操作で定型の形に入力する。
 * 下敷き=公開版の試合(未公開ならメタだけの空の試合)。入力した構造化情報はノートと同じ保存先に置く。
 */
export default async function FlickLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireHiddenAccess(id, `/admin/games/${id}/flick`); // 非公開の試合は仮パスワードが要る(中身を読む前に止める)
  const [base, input, players] = await Promise.all([loadGame(id), loadFlickInput(id), loadPlayerList()]);
  if (!base) notFound();
  const masters = players.map((p) => ({ id: p.id, name: p.name, type: p.type }));
  return <GameFlick gameId={id} base={base} initialInput={input} masters={masters}>{children}</GameFlick>;
}
