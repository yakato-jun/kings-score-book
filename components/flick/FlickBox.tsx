"use client";
// 入力中の試合のボックススコア(既存の BoxScore をそのまま使う)
import { BoxScore } from "@/components/game/BoxScore";
import { useScorebookCtx } from "./ScorebookContext";

export function FlickBox() {
  const { doc, nameOf, href } = useScorebookCtx();
  if (!doc.plate_appearances.length) return <p className="muted">まだ記録がありません</p>;
  return <div><BoxScore doc={doc} nameOf={nameOf} seasonGames={[doc]} isGuestRoster={() => false} gridHref={(anc) => `${href}/text#${anc}`} /></div>;
}
