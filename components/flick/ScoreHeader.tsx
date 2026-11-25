"use client";
// 入力画面の上部: 回・走者・アウトと、確定前の内容の要約・取消・確定。
import { BaseDiamond } from "@/components/BaseDiamond";
import { paResultLabel } from "@/lib/lineup";
import { buildPA, DURING_LABEL, type DuringEvent } from "@/lib/flick/model";
import { ownHalfOf } from "@/lib/flick/game";
import { useScorebookCtx } from "./ScorebookContext";
import { useDialog } from "@/components/DialogProvider";
import s from "./ScoreHeader.module.css";

export function ScoreHeader() {
  const { state, board, nameOf, cancel, confirm, endEdit, setMemo } = useScorebookCtx();
  const { promptText } = useDialog();
  const { draft, during, editing } = state;
  const summary = draft
    ? draft.kind === "during" ? DURING_LABEL[draft.event!] : paResultLabel(buildPA(board, { ownHalf: ownHalfOf(state.homeAway) }, draft, during)).text
    : null;
  return (
    <div className={s.head}>
      <div className={s.status}>
        <span>{board.inning}回{board.half === "top" ? "表" : "裏"}</span>
        <BaseDiamond first={!!board.runners["1"]} second={!!board.runners["2"]} third={!!board.runners["3"]} outs={board.outs} />
        <span>{board.outs}死</span>
        {editing !== null
          ? <span className={s.editing}>編集中：{nameOf(board.batter)} の打席</span>
          : during.length > 0 && <span className={s.muted}>打席中: {during.map((e) => DURING_LABEL[e.event as DuringEvent] ?? e.event).join("・")}</span>}
      </div>
      <div className={s.bar}>
        {summary !== null ? (
          <>
            <span className={s.summary}>{summary}{draft!.memo && <span className={s.memo} title={draft!.memo}>特記あり</span>}</span>
            <button type="button" className={s.cancel} onClick={async () => {
              const v = await promptText({ title: "特記事項", body: "特殊なプレーの補足を書いてください（AI集計が読んで整合させます）。", defaultValue: draft!.memo, confirmLabel: "保存" });
              if (v !== null) setMemo(v);
            }}>特記</button>
            <button type="button" className={s.cancel} onClick={cancel}>取消</button>
            <button type="button" className={s.confirm} onClick={confirm}>確定</button>
          </>
        ) : editing !== null ? (
          <>
            <span className={`${s.summary} ${s.idle}`}>結果を選び直してください</span>
            <button type="button" className={s.cancel} onClick={endEdit}>編集をやめる</button>
          </>
        ) : <span className={`${s.summary} ${s.idle}`}>{nameOf(board.batter)} の打席</span>}
      </div>
    </div>
  );
}
