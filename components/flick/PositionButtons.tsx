"use client";
// 9つの守備位置。フリックで打球結果を選ぶ(意味づけは lib/flick/gestures の FIELDER)。
// 候補が出ている間は薄く出す(dim)。打球が飛んだ守備位置(hot)だけは、色を変えてはっきり出す。
import { FIELDER } from "@/lib/flick/gestures";
import { POS_LABEL, POS_XY } from "@/lib/flick/geometry";
import type { DraftKind, DraftOpt } from "@/lib/flick/model";
import { FlickChip } from "./FlickChip";

export function PositionButtons({ onPick, dim, hot }: { onPick: (pos: string, kind: DraftKind, opt: DraftOpt) => void; dim?: boolean; hot?: string | null }) {
  return (
    <>
      {Object.keys(POS_XY).map((p) => (
        <FlickChip key={p} x={POS_XY[p][0]} y={POS_XY[p][1]} label={POS_LABEL[p]} look="position" def={FIELDER} dim={dim && hot !== p} hot={hot === p}
          onPick={([kind, opt]) => onPick(p, kind, opt)} />
      ))}
    </>
  );
}
