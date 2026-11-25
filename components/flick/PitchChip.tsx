"use client";
// ファウルグラウンド左の起点。打席の途中の出来事(暴投・捕逸・ボーク)と「その他」を、フリックで選ぶ(意味づけは lib/flick/gestures の PITCH)。
// 面に4方向の中身を書いておく(開かなくても、どの方向に何があるかが分かる)。
// 暴投・捕逸・ボークと、その他の「走者イベント」は走者がいるときだけ入る(走者がいなければ受け付けない。暴投・捕逸・ボークは薄く出す)。
import { PITCH, type PitchPick } from "@/lib/flick/gestures";
import { PITCH_XY } from "@/lib/flick/geometry";
import { FlickChip } from "./FlickChip";

const NEEDS_RUNNER = ["up", "left", "right"] as const;

export function PitchChip({ noRunner, onPick }: { noRunner: boolean; onPick: (v: PitchPick) => void }) {
  return (
    <FlickChip x={PITCH_XY[0]} y={PITCH_XY[1]} label="出来事" look="pitch" def={PITCH} face faceOff={noRunner ? [...NEEDS_RUNNER] : []}
      onPick={(v) => { if (noRunner && "during" in v) return; onPick(v); }} />
  );
}
