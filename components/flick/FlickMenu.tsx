"use client";
// 押している間だけ出る、フリックの選択肢の案内。
// 押した場所のまわりに出すと指と手に隠れて読めないので、画面の上部に、上下左右の配置のまま出す。
// 指を動かした方向の項目が光る。1段目を決めて分岐がある場合は、分岐の4項目に入れ替わる。
// 押している間だけ上の表示に重ねるので、守備図や押す場所は動かない。親の zoom の影響を受けないよう body 直下に出す。
import { createPortal } from "react-dom";
import type { FlickLive } from "./useFlick";
import type { Dir4, FlickMenuDef } from "@/lib/flick/gestures";
import s from "./FlickMenu.module.css";

const DIRS: Dir4[] = ["up", "left", "right", "down"];
const ARROW: Record<Dir4, string> = { up: "▲", down: "▼", left: "◀", right: "▶" };

/** title=押しているもの(守備位置・打者・走者の名前など) */
export function FlickMenu({ live, def, title }: { live: FlickLive | null; def: FlickMenuDef; title: string }) {
  if (!live) return null;
  const branch = live.primary ? def.branches?.[live.primary] : undefined;
  const items = branch ?? def.first;
  // 光らせる項目: 分岐中は2段目の方向、1段目を決めたあと(分岐なし)はその方向
  const cancel = live.current === "cancel";
  const [p, sub] = live.current === "tap" || cancel ? [null, null] : (live.current.split(">") as [Dir4, Dir4]);
  const on = (d: Dir4) => (branch ? sub === d : p === d);
  return createPortal(
    <div className={`${s.guide} ${cancel ? s.cancel : ""}`} aria-hidden>
      <div className={s.cross}>
        {DIRS.map((d) => items[d] && (
          <span key={d} className={`${s.cell} ${s[d]} ${on(d) ? s.on : ""}`}>{d === "right" ? `${items[d]} ${ARROW[d]}` : `${ARROW[d]} ${items[d]}`}</span>
        ))}
        <span className={`${s.cell} ${s.center}`}>{title}</span>
      </div>
      <p className={s.note}>{cancel ? "ここで指を離すと、何も入りません" : "指を動かした方向の項目が入ります。大きく離して指を離すと取消。"}</p>
    </div>,
    document.body,
  );
}
