import { notFound } from "next/navigation";
import Link from "next/link";
import { loadForView, loadPublicGames } from "@/lib/db/games";
import { loadPlayers, loadPlayerMap } from "@/lib/db/players";
import { displayResult } from "@/lib/agg";
import { seasonOf } from "@/lib/season";
import { docNameResolver } from "@/lib/names";
import { paAnchor } from "@/lib/textlog";
import { unresolvedUnclear } from "@/lib/ops/validate";
import { BoxScore, FragBadge } from "@/components/game/BoxScore";
import { DraftConfirmBar } from "./DraftConfirmBar";
import { requireHiddenAccess } from "@/lib/hidden-gate";

export const dynamic = "force-dynamic";

export default async function GamePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ preview?: string; gen?: string }> }) {
  const { id } = await params;
  await requireHiddenAccess(id, `/games/${id}`); // 非公開の試合は仮パスワードが要る(中身を読む前に止める)
  const sp = await searchParams;
  const view = await loadForView(id, { preview: sp.preview === "1", gen: sp.gen ? Number(sp.gen) : undefined });
  if (!view) notFound();
  const doc = view.doc;
  const players = await loadPlayers();
  const masterMap = await loadPlayerMap(); // 種別(type)参照用: 出欠一覧の助っ人バッジ(roster link→マスタ種別 "guest")の判定に使う
  // §9: 人物解決は participants(=試合の人リスト)が正本。box行の助っ人キーは「試合ID:参加者ID」なので参加者部で解決。
  const nameOf = docNameResolver(doc, players);
  const g = doc.game;
  // 最終結果は「基本は記録スコアから導出・手入力は上書き」。displayResult が一元窓口。
  const dr = displayResult(doc);
  const seasonGames = (await loadPublicGames()) // 通算に非公開の試合は入れない(非公開の試合を開いたときは下で自身だけ足す)
    .filter((gd) => seasonOf(gd.game.date) === seasonOf(g.date) && gd.game.date <= g.date)
    .map((gd) => (gd.game.id === g.id ? doc : gd));
  if (!seasonGames.some((gd) => gd.game.id === g.id)) seasonGames.push(doc);
  const hasFragments = (doc.direct_stats?.length ?? 0) > 0;
  // 要確認(unclear)が付いた打席のアンカー集合。確定バーの件数表示に使う(マス目の ⚠ は BoxScore 側で同じ判定)。
  const flaggedAnchors = new Set(
    doc.plate_appearances
      .filter((p) => unresolvedUnclear(p).length > 0)
      .map((p) => paAnchor(p.inning, p.half, p.order))
  );

  return (
    <div>
      {/* 未公開の下書きをプレビュー中: 確定/破棄の導線をこの画面に集約(§非破壊フロー) */}
      {view.draft && <DraftConfirmBar id={id} flagsCount={flaggedAnchors.size} />}
      <h1>{g.date}　vs {g.opponent} <FragBadge on={hasFragments} /></h1>
      <p className="muted">
        {g.league ?? ""}　{dr ? `${dr.our} - ${dr.their}（${{ win: "勝", loss: "負", tie: "分" }[dr.outcome]}${dr.manual && dr.decided_by === "forfeit" ? "・不戦" : ""}）` : ""}
      </p>
      {view.mode !== "public" && (
        <p className="previewbar">
          {view.mode === "version"
            ? "以前の版を表示中"
            : view.draft
              ? "未確定の集計結果（未公開）を表示中"
              : "プレビュー（公開版）"}
          　<Link href={`/games/${id}`}>公開版へ</Link>
          　<Link href={`/admin/games/${id}`}>編集に戻る</Link>
        </p>
      )}
      <BoxScore doc={doc} nameOf={nameOf} seasonGames={seasonGames}
        isGuestRoster={(pid) => masterMap.get(pid)?.type === "guest"}
        gridHref={(anc) => `/games/${id}/text#${anc}`} />
    </div>
  );
}
