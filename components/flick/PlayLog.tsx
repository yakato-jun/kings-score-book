"use client";
// 記録の一覧と、選んだ記録の詳細。入力画面の上に、画面いっぱいに重ねて開く(見ている間、守備図は要らない)。
//  一覧 = 1件1行「打者 / 結果 / そのあとの状況」。新しいものが下。
//  詳細 = 行を押すと、その記録が「何がどう入力されたか」を、言葉とプレーの絵で出す。「直す」で、その記録を候補として開く。
// 親の zoom の影響を受けないよう body 直下に出す。
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BaseDiamond } from "@/components/BaseDiamond";
import type { RecordRow, Sel } from "@/lib/flick/records";
import { errorWord, shortName, throwsNote } from "@/lib/flick/words";
import { Field } from "./Field";
import { PlayPicture } from "./PlayPicture";
import { RecordLine } from "./PlayPanel";
import { useScorebookCtx } from "./ScorebookContext";
import s from "./PlayLog.module.css";

const same = (a: Sel | null, b: Sel) => !!a && JSON.stringify(a) === JSON.stringify(b);

/** rows=記録の並び / initial=開いたときに詳細を出す記録(null=一覧から) / onEdit=その記録を直す(候補として開く) */
export function PlayLog({ rows, initial, onClose, onEdit }: { rows: RecordRow[]; initial: Sel | null; onClose: () => void; onEdit: (sel: Sel) => void }) {
  const { nameOf, recordOf } = useScorebookCtx();
  const [picked, setPicked] = useState<Sel | null>(initial);
  const box = useRef<HTMLDivElement>(null);
  // 一覧を開いたら、一番下(最新)を見せる
  useEffect(() => { if (!picked && box.current) box.current.scrollTop = box.current.scrollHeight; }, [picked]);

  const row = picked ? rows.find((r) => same(picked, r.sel)) : null;
  let body: React.ReactNode;
  if (row) {
    const { draft, before } = recordOf(row.sel);
    body = (
      <div className={s.detail}>
        <p className={s.who}>{row.inning}　{row.who || "打席中"}</p>
        <p className={s.result}>{row.result}{row.runs ? <span> {row.runs}点</span> : null}</p>
        <p className={s.sit}>
          <BaseDiamond first={!!row.after.runners["1"]} second={!!row.after.runners["2"]} third={!!row.after.runners["3"]} outs={Math.min(row.after.outs, 2)} label={row.situation} />
          {row.situation}
        </p>
        {draft && (draft.errors.length > 0 || throwsNote(draft)) && (
          <p className={s.note}>{[throwsNote(draft), ...draft.errors.map(errorWord)].filter(Boolean).join("　")}</p>
        )}
        {draft?.memo && <p className={s.note}>特記　{draft.memo}</p>}
        {draft && <div className={s.pic}><Field><PlayPicture before={before} draft={draft} nameOf={(id) => shortName(nameOf(id))} positions /></Field></div>}
        {draft && <button type="button" className={s.edit} onClick={() => onEdit(row.sel)}>この記録を直す</button>}
      </div>
    );
  } else {
    let head = "";
    body = (
      <div ref={box} className={s.list}>
        {rows.length === 0 && <p className={s.empty}>まだ記録がありません。</p>}
        {rows.map((r) => {
          const h = r.inning !== head ? ((head = r.inning), <div key={`h${JSON.stringify(r.sel)}`} className={s.inning}>{r.inning}</div>) : null;
          return [h, <button type="button" key={JSON.stringify(r.sel)} className={`${s.line} ${r.sel.type === "during" ? s.during : ""}`} onClick={() => setPicked(r.sel)}><RecordLine row={r} /></button>];
        })}
      </div>
    );
  }
  return createPortal(
    <div className={s.sheet}>
      <div className={s.head}>
        <b>{row ? "記録" : "記録の一覧"}</b>
        {row && <button type="button" className={s.btn} onClick={() => setPicked(null)}>一覧</button>}
        <button type="button" className={`${s.btn} ${s.close}`} onClick={onClose}>入力に戻る</button>
      </div>
      {body}
    </div>,
    document.body,
  );
}
