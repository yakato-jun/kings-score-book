"use client";
// 入力画面の守備図。状態に応じて重ねる部品を切り替える:
// 下書きなし=守備位置・打者・走者・投球のフリック / 下書きあり=走者の動きとドラッグ(ゴロ・失策・犠打は送球のなぞり)。
import { Field } from "./Field";
import { Diamond } from "./Diamond";
import { PositionButtons } from "./PositionButtons";
import { BatterChip } from "./BatterChip";
import { RunnerChips } from "./RunnerChips";
import { PitchChip } from "./PitchChip";
import { RunnerMoves } from "./RunnerMoves";
import { RunnerDrag } from "./RunnerDrag";
import { ThrowTrace } from "./ThrowTrace";
import { useScorebookCtx } from "./ScorebookContext";
import Link from "next/link";
import s from "./ScoreInput.module.css";

export function ScoreInput() {
  const { state, board, nameOf, href, start, startDuring, setSequence, moveRunner } = useScorebookCtx();
  const { draft } = state;
  const throwMode = !!draft && (draft.kind === "ground" || draft.kind === "error" || draft.kind === "SH");
  const noRunner = !board.runners["1"] && !board.runners["2"] && !board.runners["3"];
  if (!state.homeAway || !state.lineups.length) {
    return <p className={s.empty}>先に <Link href={`${href}/order`}>オーダー</Link> で{state.homeAway ? "" : "先攻・後攻と"}スタメンを入力してください。</p>;
  }
  return (
    <div className={s.fit}>
      <Field highlight={throwMode}>
        <Diamond runners={board.runners} />
        {draft ? (
          <>
            <RunnerMoves moves={draft.moves} batterOutAtHome={(draft.kind === "K" && !draft.droppedK) || draft.kind === "fly"} />
            {throwMode
              ? <ThrowTrace sequence={draft.sequence} onChange={setSequence} />
              : <PositionButtons onPick={(pos, kind, opt) => start(kind, pos, opt)} />}
            <RunnerDrag moves={draft.moves} nameOf={nameOf} onMove={moveRunner} />
          </>
        ) : (
          <>
            <PositionButtons onPick={(pos, kind, opt) => start(kind, pos, opt)} />
            <BatterChip label={nameOf(board.batter)} onPick={(kind, opt) => start(kind, null, opt)} />
            {state.editing === null && (
              // 打席中イベントは新しい打席の入力でだけ受け付ける(編集はその打席の結果だけを直す)
              <>
                <RunnerChips runners={board.runners} nameOf={nameOf} onEvent={startDuring} />
                <PitchChip disabled={noRunner} onEvent={(ev) => startDuring(ev, null)} />
              </>
            )}
          </>
        )}
      </Field>
    </div>
  );
}
