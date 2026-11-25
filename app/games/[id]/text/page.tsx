import { notFound } from "next/navigation";
import Link from "next/link";
import { loadForView } from "@/lib/db/games";
import { loadPlayers } from "@/lib/db/players";
import { ResolveButton } from "./ResolveButton";
import { docNameResolver } from "@/lib/names";
import { unresolvedUnclear } from "@/lib/ops/validate";
import { PlayByPlay } from "@/components/game/PlayByPlay";
import { DraftConfirmBar } from "../DraftConfirmBar";
import { requireHiddenAccess } from "@/lib/hidden-gate";

export const dynamic = "force-dynamic";

export default async function GameTextPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ preview?: string; gen?: string }> }) {
  const { id } = await params;
  await requireHiddenAccess(id, `/games/${id}/text`); // 非公開の試合は仮パスワードが要る(中身を読む前に止める)
  const sp = await searchParams;
  const view = await loadForView(id, { preview: sp.preview === "1", gen: sp.gen ? Number(sp.gen) : undefined });
  if (!view) notFound();
  const doc = view.doc;
  const players = await loadPlayers();
  const g = doc.game;

  // §9: 人物解決は participants(=試合の人リスト)が正本(roster=マスタ名/guest=実名/相手=位置のみ)
  const nameOf = docNameResolver(doc, players);

  const away = g.home_away === "away";
  const firstName = away ? "キングス" : g.opponent; // 先攻(表)
  const secondName = away ? g.opponent : "キングス"; // 後攻(裏)
  // 未解決の要確認(unclear)を持つ打席数。確定バーの件数表示に渡す(⚠ は各打席に出る)。
  const flagsCount = doc.plate_appearances.filter((p) => unresolvedUnclear(p).length > 0).length;

  return (
    <div>
      {/* 未公開の下書きをプレビュー中: 確定/破棄の導線をこの画面に集約(§非破壊フロー) */}
      {view.draft && <DraftConfirmBar id={id} flagsCount={flagsCount} />}
      {view.mode !== "public" && (
        <p className="previewbar">
          {view.mode === "version"
            ? "以前の版を表示中"
            : view.draft
              ? "未確定の集計結果（未公開）を表示中"
              : "プレビュー（公開版）"}
          　<Link href={`/games/${id}/text`}>公開版へ</Link>
          　<Link href={`/admin/games/${id}`}>編集に戻る</Link>
        </p>
      )}
      <h1>{g.date}　テキスト速報</h1>
      <p className="muted">
        {firstName}（先攻） vs {secondName}（後攻）
        {g.result ? `　${g.result.our_score} - ${g.result.their_score}` : ""}
      </p>

      <PlayByPlay doc={doc} nameOf={nameOf}
        paTools={(pa, order) => view.mode === "preview" && !view.draft && (
          // 公開版プレビュー中のみ「修正」=ノートに打席を頭出し。下書き中は出さない(直すならノートを直して再集計)。
          <Link className="pbp-edit" href={`/admin/games/${id}/note?edit=${pa.inning}-${pa.half}-${order}`}>修正</Link>
        )}
        unclearTools={(pa, order, rule) => view.mode === "preview" && (
          <ResolveButton gameId={id} inning={pa.inning} half={pa.half} order={order} rule={rule} />
        )} />
    </div>
  );
}
