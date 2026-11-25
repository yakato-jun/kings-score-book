"use client";
// 打席の結果のうち、打球が飛ばないもの(三振・四球・死球・犠打)の起点。ファウルグラウンド右に置き、面に4方向の中身を書く
// (意味づけは lib/flick/gestures の BATTER)。本塁には、いまの打者の名前を出すだけ(押すものではない)。
import { BATTER } from "@/lib/flick/gestures";
import { BASE_XY, RESULT_XY } from "@/lib/flick/geometry";
import type { DraftKind, DraftOpt } from "@/lib/flick/model";
import { FlickChip } from "./FlickChip";
import s from "./FlickChip.module.css";

export function BatterChip({ label, onPick, dim }: { label: string; onPick: (kind: DraftKind, opt: DraftOpt) => void; dim?: boolean }) {
  return (
    <>
      {!dim && <span className={s.slot} style={{ left: `${BASE_XY.H[0]}%`, top: `${BASE_XY.H[1]}%` }}><span className={`${s.chip} ${s.batter} ${s.name}`}>{label}</span></span>}
      <FlickChip x={RESULT_XY[0]} y={RESULT_XY[1]} label={label} look="batter" def={BATTER} face dim={dim} onPick={([k, o]) => onPick(k, o)} />
    </>
  );
}
