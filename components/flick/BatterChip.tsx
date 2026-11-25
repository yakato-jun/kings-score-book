"use client";
// 本塁の打者。フリックで三振・四球・死球・犠打などを選ぶ(意味づけは lib/flick/gestures の BATTER)。
import { BATTER } from "@/lib/flick/gestures";
import { BASE_XY } from "@/lib/flick/geometry";
import type { DraftKind, DraftOpt } from "@/lib/flick/model";
import { FlickChip } from "./FlickChip";

export function BatterChip({ label, onPick, dim }: { label: string; onPick: (kind: DraftKind, opt: DraftOpt) => void; dim?: boolean }) {
  return <FlickChip x={BASE_XY.H[0]} y={BASE_XY.H[1]} label={label} look="batter" def={BATTER} dim={dim} onPick={([k, o]) => onPick(k, o)} />;
}
