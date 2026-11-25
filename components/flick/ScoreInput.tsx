"use client";
// 入力画面の守備図。主役は、場面ごとに1つ:
//  次のプレーを待つ間 = いまの盤面。打球は飛んだ守備位置、盗塁などは走者を、押したまま指を動かして入れる。
//                      三振・四球などはファウルグラウンド右、暴投・捕逸・その他は左の起点から入れる(面に4方向の中身が書いてある)。
//  候補が出ている間   = そのプレーの絵(走者はプレーのあとの塁)。見たプレーと違う走者を押して、行き先を直す。
//                      守備位置と打者は薄く残り、フリックし直すと候補の結果を入れ替える。
//  送球を入れ直す間   = 守備位置をなぞる表示。
import { Field } from "./Field";
import { Diamond } from "./Diamond";
import { PositionButtons } from "./PositionButtons";
import { BatterChip } from "./BatterChip";
import { RunnerChips } from "./RunnerChips";
import { PitchChip } from "./PitchChip";
import { ThrowTrace } from "./ThrowTrace";
import { PlayPicture } from "./PlayPicture";
import { useScorebookCtx } from "./ScorebookContext";
import { shortName } from "@/lib/flick/words";
import type { Focus } from "./PlayPanel";
import Link from "next/link";
import s from "./ScoreInput.module.css";

export function ScoreInput({ focus, setFocus }: { focus: Focus; setFocus: (f: Focus) => void }) {
  const { state, board, pending, pendingBefore, nameOf, href, enter, enterDuring, setSequence } = useScorebookCtx();
  const noRunner = !board.runners["1"] && !board.runners["2"] && !board.runners["3"];
  if (!state.homeAway || !state.lineups.at(-1)?.entries.some((e) => e.order != null)) {
    return <div className={s.fit}><p className={s.empty}>先に <Link href={`${href}/order`}>オーダー</Link> で{state.homeAway ? "" : "先攻・後攻と"}スタメンを入力してください。</p></div>;
  }
  const short = (id: string) => shortName(nameOf(id));
  if (pending && pendingBefore) {
    const d = pending.draft;
    if (focus?.type === "trace") {
      return <div className={s.fit}><Field highlight><Diamond runners={pendingBefore.runners} /><ThrowTrace sequence={d.sequence} onChange={(seq) => { setSequence(seq); setFocus(null); }} /></Field></div>;
    }
    const reenter = d.kind !== "during"; // 打席の候補は、フリックし直して結果を入れ替えられる
    return (
      <div className={s.fit}>
        <Field>
          <PlayPicture before={pendingBefore} draft={d} nameOf={short} focusId={focus?.type === "runner" ? focus.id : null}
            onRunner={(id) => setFocus(focus?.type === "runner" && focus.id === id ? null : { type: "runner", id })} />
          {reenter && (
            <>
              <PositionButtons dim hot={d.hitTo} onPick={(pos, kind, opt) => { setFocus(null); enter(kind, pos, opt); }} />
              <BatterChip dim label={short(pendingBefore.batter)} onPick={(kind, opt) => { setFocus(null); enter(kind, null, opt); }} />
            </>
          )}
        </Field>
      </div>
    );
  }
  return (
    <div className={s.fit}>
      <Field>
        <Diamond runners={board.runners} />
        <PositionButtons onPick={(pos, kind, opt) => enter(kind, pos, opt)} />
        <BatterChip label={short(board.batter)} onPick={(kind, opt) => enter(kind, null, opt)} />
        <RunnerChips runners={board.runners} nameOf={short} onEvent={enterDuring} />
        <PitchChip noRunner={noRunner} onPick={(v) => ("during" in v ? enterDuring(v.during, null) : enter(v.pa[0], null, v.pa[1]))} />
      </Field>
    </div>
  );
}
