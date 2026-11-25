import { notFound } from "next/navigation";
import Link from "next/link";
import { loadGame } from "@/lib/db/games";
import { isHiddenGame, setGameHidden } from "@/lib/db/hidden";
import { requireHiddenAccess } from "@/lib/hidden-gate";
import { revalidatePath } from "next/cache";
import { GameTabs } from "./GameTabs";

export const dynamic = "force-dynamic";

/** 試合の編集ハブ。共有タブ(メタ・出欠 / ノート / 版履歴)＋ビューへのプレビュー導線を被せ、子(各タブ)を中身に出す。 */
export default async function GameAdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireHiddenAccess(id, `/admin/games/${id}`); // 非公開の試合は仮パスワードが要る
  const doc = await loadGame(id);
  if (!doc) notFound();
  const g = doc.game;
  const hidden = await isHiddenGame(id);

  // 非公開 ⇔ 公開側に出す の切り替え。非公開にした直後は、この画面も仮パスワードが要るようになる
  async function toggleHidden() {
    "use server";
    await setGameHidden(id, !(await isHiddenGame(id)));
    revalidatePath("/", "layout");
  }
  return (
    <div>
      {/* 見出し一式。フリック入力では画面を入力に使うため隠し、代わりに1行の見出しを出す(components/flick/GameFlick) */}
      <div className="gamehead">
      <p className="muted" style={{ margin: "0 0 0.4rem" }}>
        <Link href="/admin/games">← 試合管理</Link>
      </p>
      <h1>{g.date}　{g.opponent}<span className="muted" style={{ fontSize: "0.62em", marginLeft: "0.5rem", fontWeight: 400 }}>編集</span></h1>
      <div className="pvbar">
        <span className="pvbar-label">プレビュー（公開ビュー）</span>
        <Link href={`/games/${id}?preview=1`} className="pvbar-btn">ボックス</Link>
        <Link href={`/games/${id}/text?preview=1`} className="pvbar-btn">テキスト</Link>
      </div>
      <form action={toggleHidden} className="hiddenbar">
        {hidden
          ? <><span className="hiddenchip">非公開</span><span className="muted">試合一覧・シーズン成績に出していません。</span><button>試合一覧・成績に出す</button></>
          : <button className="hiddenbar-quiet">この試合を非公開にする</button>}
      </form>
      <GameTabs id={id} />
      </div>
      {children}
    </div>
  );
}
