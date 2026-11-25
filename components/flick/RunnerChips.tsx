"use client";
// 塁上の走者。フリックで盗塁・盗塁死・牽制死を選ぶ(意味づけは lib/flick/gestures の RUNNER)。
import { RUNNER } from "@/lib/flick/gestures";
import { BASE_XY } from "@/lib/flick/geometry";
import { BASES, type Base, type DuringEvent } from "@/lib/flick/model";
import { FlickChip } from "./FlickChip";

export function RunnerChips({ runners, nameOf, onEvent }: {
  runners: Record<Base, string | null>; nameOf: (id: string) => string; onEvent: (ev: DuringEvent, base: Base) => void;
}) {
  return (
    <>
      {BASES.map((b) => runners[b] && (
        <FlickChip key={b} x={BASE_XY[b][0]} y={BASE_XY[b][1] + 5} label={nameOf(runners[b]!)} look="runner" def={RUNNER}
          onPick={(ev) => onEvent(ev, b)} />
      ))}
    </>
  );
}
