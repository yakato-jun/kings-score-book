"use client";
// メンバー表(打順・守備・選手)。上から打順の順に、縦1列で並べる。
// 行を押すと、その行の下に操作が開く(守備位置・打順の上下・交代・外す)。下の控えを押すと、打順の最後に入る。
// 控えは出席者(この試合の参加者)を先に出す。出席にしていない選手も選べ、選ぶとこの試合の参加者に加わる。
// 中身の変更は onChange で返すだけ(スタメンの編集か、選手交代かは、呼び出し側が決める)。
import { useState } from "react";
import { POS_LABEL } from "@/lib/flick/geometry";
import { FIELD_POSITIONS, pidOfMaster, posWord, renumber, type OrderEntry } from "@/lib/flick/lineup";
import type { PositionId } from "@/lib/types/v2";
import { useScorebookCtx } from "./ScorebookContext";
import s from "./MemberTable.module.css";

export function MemberTable({ entries, onChange }: { entries: OrderEntry[]; onChange: (entries: OrderEntry[]) => void }) {
  const { state, nameOf, masters, addRoster } = useScorebookCtx();
  const [open, setOpen] = useState<string | null>(null); // 操作を開いている行
  const [subbing, setSubbing] = useState(false); // 交代する相手を選んでいる
  const [showOthers, setShowOthers] = useState(false);
  const batting = entries.filter((e) => e.order != null).sort((a, b) => a.order! - b.order!);
  const fieldOnly = entries.filter((e) => e.order == null);
  const opened = entries.find((e) => e.player_id === open) ?? null;

  const apply = (bat: OrderEntry[], fld: OrderEntry[]) => onChange(renumber([...bat, ...fld]));
  const each = (f: (e: OrderEntry) => OrderEntry) => apply(batting.map(f), fieldOnly.map(f));

  // 控え: 並んでいない選手。出席者を先に、残りは出すときだけ
  const inLineup = new Set(entries.map((e) => e.player_id));
  const attending = new Set(state.participants.flatMap((p) => (p.link.kind === "roster" ? [p.link.player_id] : [])));
  const free = masters.filter((m) => !inLineup.has(pidOfMaster(state.participants, m.id)));
  const bench = free.filter((m) => attending.has(m.id));
  const others = free.filter((m) => !attending.has(m.id));
  const masterOf = (pid: string) => { const p = state.participants.find((x) => x.id === pid); return p?.link.kind === "roster" ? p.link.player_id : pid.startsWith("r-") ? pid.slice(2) : pid; };

  const toggle = (pid: string) => { setSubbing(false); setOpen(open === pid ? null : pid); };
  const setPos = (pos: PositionId | null) => {
    if (!opened) return;
    // 守備位置 1〜9 に先客がいれば入れ替える(先客は、この選手の元の守備位置へ)。指名打者・なし は何人いてもよい
    const holder = pos != null && pos !== "DH" ? entries.find((e) => e.position_id === pos && e.player_id !== opened.player_id) : undefined;
    each((e) => (e.player_id === opened.player_id ? { ...e, position_id: pos } : holder && e.player_id === holder.player_id ? { ...e, position_id: opened.position_id } : e));
  };
  const move = (d: -1 | 1) => {
    if (!opened) return;
    const i = batting.findIndex((e) => e.player_id === opened.player_id), j = i + d;
    if (i < 0 || j < 0 || j >= batting.length) return;
    const b = [...batting];
    [b[i], b[j]] = [b[j], b[i]];
    apply(b, fieldOnly);
  };
  const toggleBatting = () => {
    if (!opened) return;
    if (opened.order != null) apply(batting.filter((e) => e.player_id !== opened.player_id), [...fieldOnly, { ...opened, order: null }]);
    else apply([...batting, { ...opened, order: batting.length + 1 }], fieldOnly.filter((e) => e.player_id !== opened.player_id));
  };
  const remove = () => {
    if (!opened) return;
    apply(batting.filter((e) => e.player_id !== opened.player_id), fieldOnly.filter((e) => e.player_id !== opened.player_id));
    setOpen(null);
  };
  /** 控えの選手を押した: 交代の相手を選んでいればその選手と交代(打順と守備位置を引き継ぐ)、そうでなければ打順の最後に入る */
  const pick = (masterId: string) => {
    const pid = pidOfMaster(state.participants, masterId);
    addRoster(masterId);
    if (opened && subbing) { each((e) => (e.player_id === opened.player_id ? { ...e, player_id: pid } : e)); setSubbing(false); setOpen(pid); return; }
    apply([...batting, { player_id: pid, order: batting.length + 1, position_id: null }], fieldOnly);
    setOpen(pid);
  };

  const pill = (m: { id: string; name: string; type?: string }) => (
    <button type="button" key={m.id} className={`${s.pill} ${m.type === "guest" ? s.guest : ""}`} onClick={() => pick(m.id)} data-master={m.id}>
      {m.name}{m.type === "guest" && <small>助っ人</small>}
    </button>
  );
  const benchPills = (
    <>
      <div className={s.pills}>{bench.map(pill)}{bench.length === 0 && <span className={s.none}>なし</span>}</div>
      {others.length > 0 && (
        <>
          <button type="button" className={s.more} onClick={() => setShowOthers((v) => !v)} data-act="others">{showOthers ? "▲" : "▼"} 出席にしていない選手（{others.length}人）</button>
          {showOthers && <div className={s.pills}>{[...others.filter((m) => m.type !== "guest"), ...others.filter((m) => m.type === "guest")].map(pill)}</div>}
        </>
      )}
    </>
  );

  const row = (e: OrderEntry) => {
    const on = open === e.player_id;
    const iBat = batting.findIndex((x) => x.player_id === e.player_id);
    return (
      <li key={e.player_id} className={on ? s.on : ""}>
        <button type="button" className={s.row} onClick={() => toggle(e.player_id)} aria-expanded={on}
          data-master={masterOf(e.player_id)} data-order={e.order ?? ""} data-pos={e.position_id ?? ""}>
          <span className={s.ord}>{e.order ?? "―"}</span>
          <span className={`${s.pos} ${e.position_id == null ? s.posNone : ""}`}>{posWord(e.position_id)}</span>
          <span className={s.name}>{nameOf(e.player_id)}</span>
        </button>
        {on && (
          <div className={s.panel}>
            <div className={s.line}>
              <span className={s.label}>守備</span>
              <div className={s.posbtns}>
                {FIELD_POSITIONS.map((p) => (
                  <button type="button" key={p} className={`${s.posbtn} ${e.position_id === p ? s.posOn : ""}`} onClick={() => setPos(p as PositionId)} data-pos={p}>{POS_LABEL[p]}</button>
                ))}
                <button type="button" className={`${s.posbtn} ${e.position_id === "DH" ? s.posOn : ""}`} onClick={() => setPos("DH" as PositionId)} data-pos="DH">指</button>
                <button type="button" className={`${s.posbtn} ${e.position_id == null ? s.posOn : ""}`} onClick={() => setPos(null)} data-pos="none">―</button>
              </div>
            </div>
            <div className={s.line}>
              <span className={s.label}>打順</span>
              <div className={s.acts}>
                <button type="button" disabled={iBat <= 0} onClick={() => move(-1)} data-act="up">↑ 上へ</button>
                <button type="button" disabled={iBat < 0 || iBat >= batting.length - 1} onClick={() => move(1)} data-act="down">↓ 下へ</button>
                <button type="button" className={e.order == null ? s.actOn : ""} onClick={toggleBatting} data-act="batting">打順なし</button>
              </div>
            </div>
            <div className={s.line}>
              <span className={s.label}>選手</span>
              <div className={s.acts}>
                <button type="button" className={subbing ? s.actOn : ""} onClick={() => setSubbing((v) => !v)} data-act="sub">交代</button>
                <button type="button" onClick={remove} data-act="remove">外す</button>
              </div>
            </div>
            {subbing && <div className={s.subs}><p className={s.sub}>交代で入る選手</p>{benchPills}</div>}
          </div>
        )}
      </li>
    );
  };
  const empty = FIELD_POSITIONS.filter((p) => !entries.some((e) => e.position_id === p));

  return (
    <div className={s.wrap}>
      <div className={s.head}><span className={s.ord}>打順</span><span className={s.posHead}>守備</span><span>選手</span></div>
      <ol className={s.rows}>
        {batting.map(row)}
        {fieldOnly.map(row)}
      </ol>
      {entries.length > 0 && empty.length > 0 && <p className={s.warn}>守備の空き　{empty.map((p) => POS_LABEL[p]).join("・")}</p>}
      {!(opened && subbing) && <><p className={s.sub}>控え</p>{benchPills}</>}
    </div>
  );
}
