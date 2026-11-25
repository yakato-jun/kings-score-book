"use client";
// ファウルグラウンドの投球イベント。フリックで暴投・捕逸・ボークを選ぶ(意味づけは lib/flick/gestures の PITCH)。走者がいなければ押せない。
import { PITCH } from "@/lib/flick/gestures";
import { PITCH_XY } from "@/lib/flick/geometry";
import type { DuringEvent } from "@/lib/flick/model";
import { FlickChip } from "./FlickChip";

export function PitchChip({ disabled, onEvent }: { disabled: boolean; onEvent: (ev: DuringEvent) => void }) {
  return <FlickChip x={PITCH_XY[0]} y={PITCH_XY[1]} label="投球" look="pitch" def={PITCH} onPick={onEvent} disabled={disabled} />;
}
