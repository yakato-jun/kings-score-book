"use client";
// 試合編集の「フリック入力」タブの枠。下敷きの試合と保存済みの構造化情報から状態を作り、変更を自動保存する。
import type { ReactNode } from "react";
import type { GameDoc } from "@/lib/types/v2";
import type { FlickInput } from "@/lib/flick/input";
import type { MasterPlayer } from "@/lib/flick/lineup";
import { ScorebookProvider } from "./ScorebookContext";
import { FlickTabs } from "./FlickTabs";
import s from "./GameFlick.module.css";

async function saveInput(gameId: string, input: FlickInput, leaving: boolean): Promise<void> {
  // leaving=画面を離れる直前の保存。keepalive で最後まで送り切る(keepalive は送れる大きさに上限があるので、このときだけ使う)
  const res = await fetch("/api/flick", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ gameId, input }), keepalive: leaving });
  if (!res.ok) throw new Error("保存に失敗しました");
}

export function GameFlick({ gameId, base, initialInput, masters, children }: {
  gameId: string; base: GameDoc; initialInput: FlickInput | null; masters: MasterPlayer[]; children: ReactNode;
}) {
  const href = `/admin/games/${gameId}/flick`;
  return (
    <ScorebookProvider base={base} initialInput={initialInput} masters={masters} href={href} save={(input, leaving) => saveInput(gameId, input, leaving)}>
      <div className={s.root}>
        <FlickTabs href={href} />
        <div className={s.body}>{children}</div>
      </div>
    </ScorebookProvider>
  );
}
