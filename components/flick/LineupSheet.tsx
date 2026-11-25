"use client";
// 入力画面の上に重ねて開くオーダー(試合中の交代・守備位置の変更)。タブを移らずに直して、閉じればすぐ入力に戻れる。
// 中身はオーダーの画面と同じ部品(LineupBoard)。親の zoom の影響を受けないよう body 直下に出す。
import { createPortal } from "react-dom";
import { LineupBoard } from "./LineupBoard";
import { useScorebookCtx } from "./ScorebookContext";
import s from "./LineupSheet.module.css";

export function LineupSheet({ onClose }: { onClose: () => void }) {
  const { undo, canUndo } = useScorebookCtx();
  return createPortal(
    <div className={s.sheet}>
      <div className={s.head}>
        <b>交代・守備位置の変更</b>
        <button type="button" className={s.btn} onClick={undo} disabled={!canUndo}>↶ 1つ戻す</button>
        <button type="button" className={`${s.btn} ${s.close}`} onClick={onClose}>入力に戻る</button>
      </div>
      <div className={s.body}><LineupBoard compact /></div>
    </div>,
    document.body,
  );
}
