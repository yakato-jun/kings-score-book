"use client";
// 入力中の試合のテキスト速報(既存の PlayByPlay)。各打席の「編集」で、その打席を入力画面に候補として開く(直して確定する)
import { useRouter } from "next/navigation";
import { PlayByPlay } from "@/components/game/PlayByPlay";
import { useScorebookCtx } from "./ScorebookContext";

export function FlickText() {
  const { doc, nameOf, open, href } = useScorebookCtx();
  const router = useRouter();
  if (!doc.plate_appearances.length) return <p className="muted">まだ記録がありません</p>;
  return (
    <div>
      <PlayByPlay doc={doc} nameOf={nameOf}
        paTools={(pa) => (
          <button type="button" className="pbp-edit" onClick={() => { open({ type: "pa", index: doc.plate_appearances.indexOf(pa) }); router.push(href); }}>編集</button>
        )} />
    </div>
  );
}
