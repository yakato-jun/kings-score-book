"use client";
// 自軍オーダーの入力。打順の行(選手・守備位置)と、打順に入らない守備の行を編集して「反映」する。
// 試合前はスタメンを直し、試合中は次の打席の前から有効な変更(交代・守備変更・打順入れ替え・途中参加)になる。
import { useState } from "react";
import { useDialog } from "@/components/DialogProvider";
import { POS_LABEL } from "@/lib/flick/geometry";
import { FIELD_POSITIONS, lineupProblems, lineupWarnings, nextGuestId, pidOfMaster, renumber, type OrderEntry } from "@/lib/flick/lineup";
import type { PositionId } from "@/lib/types/v2";
import { useScorebookCtx } from "./ScorebookContext";
import s from "./LineupEditor.module.css";

const POS_CHOICES: [string, string][] = [...FIELD_POSITIONS.map((p) => [p, `${p} ${POS_LABEL[p]}`] as [string, string]), ["DH", "DH(打撃のみ)"]];
// 変更の種類の表示名。公開版から読んだ版には、過去の集計が付けた種類名も入っている
const REASON: Record<string, string> = {
  start: "スタメン", substitution: "選手交代", defensive_change: "守備変更", position_change: "守備変更",
  batting_order_change: "打順変更", order_change: "打順変更", dh_release: "DH解除", ejection: "退場",
};

export function LineupEditor() {
  const { state, board, nameOf, masters, setLineup, addRoster, addGuest, setHomeAway } = useScorebookCtx();
  const { promptText } = useDialog();
  const current = state.lineups.at(-1)?.entries ?? [];
  // スタメン未入力なら 9 人分の空き行から始める
  const blank = (): OrderEntry[] => Array.from({ length: 9 }, (_, i) => ({ player_id: "", order: i + 1, position_id: null }));
  const [rows, setRows] = useState<OrderEntry[]>(current.length ? current : blank);
  const batting = rows.filter((e) => e.order != null);
  const fieldOnly = rows.filter((e) => e.order == null);
  const problems = lineupProblems(rows);
  const warnings = lineupWarnings(rows);
  const started = state.pas.length > 0;
  const changed = JSON.stringify(rows) !== JSON.stringify(current.length ? current : blank());

  const update = (next: OrderEntry[]) => setRows(renumber(next));
  const patch = (e: OrderEntry, p: Partial<OrderEntry>) => update(rows.map((r) => (r === e ? { ...r, ...p } : r)));
  const move = (e: OrderEntry, d: -1 | 1) => {
    const i = batting.indexOf(e), j = i + d;
    if (j < 0 || j >= batting.length) return;
    const b = [...batting];
    [b[i], b[j]] = [b[j], b[i]];
    update([...b, ...fieldOnly]);
  };
  const pickPlayer = async (e: OrderEntry, v: string) => {
    if (v === "__guest") {
      const name = await promptText({ title: "助っ人を追加", body: "選手マスタにいない人の名前を入れてください。", confirmLabel: "追加" });
      if (!name?.trim()) return;
      const id = nextGuestId(state.participants);
      addGuest(name.trim());
      patch(e, { player_id: id });
      return;
    }
    if (v.startsWith("m:")) { addRoster(v.slice(2)); patch(e, { player_id: pid(v.slice(2)) }); return; }
    patch(e, { player_id: v });
  };
  const used = new Set(rows.map((r) => r.player_id));
  // マスタ選手 ⇔ 参加者ID(試合に既にいる選手は、その参加者IDを使う)
  const pid = (masterId: string) => pidOfMaster(state.participants, masterId);
  const masterOf = (playerId: string) => {
    const p = state.participants.find((x) => x.id === playerId);
    return p?.link.kind === "roster" ? p.link.player_id : playerId.startsWith("r-") ? playerId.slice(2) : null;
  };
  const selectValue = (playerId: string) => { const m = masterOf(playerId); return m ? `m:${m}` : playerId; };
  const guests = state.participants.filter((p) => p.link.kind === "guest");

  const playerSelect = (e: OrderEntry) => (
    <select className={s.player} value={e.player_id ? selectValue(e.player_id) : ""} onChange={(ev) => pickPlayer(e, ev.target.value)}>
      <option value="">（選手を選ぶ）</option>
      <optgroup label="選手">
        {masters.filter((m) => m.type !== "guest").map((m) => <option key={m.id} value={`m:${m.id}`} disabled={used.has(pid(m.id)) && e.player_id !== pid(m.id)}>{m.name}</option>)}
      </optgroup>
      <optgroup label="助っ人(マスタ)">
        {masters.filter((m) => m.type === "guest").map((m) => <option key={m.id} value={`m:${m.id}`} disabled={used.has(pid(m.id)) && e.player_id !== pid(m.id)}>{m.name}</option>)}
      </optgroup>
      {guests.length > 0 && (
        <optgroup label="この試合の助っ人">
          {guests.map((g) => <option key={g.id} value={g.id} disabled={used.has(g.id) && e.player_id !== g.id}>{nameOf(g.id)}</option>)}
        </optgroup>
      )}
      <option value="__guest">＋ 助っ人を追加…</option>
    </select>
  );
  const posSelect = (e: OrderEntry, allowDh: boolean) => (
    <select className={s.pos} value={e.position_id ?? ""} onChange={(ev) => patch(e, { position_id: (ev.target.value || null) as PositionId })}>
      <option value="">（なし）</option>
      {POS_CHOICES.filter(([v]) => allowDh || v !== "DH").map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );

  return (
    <div className={s.wrap}>
      <div className={s.sides}>
        <span>N-KINGS は</span>
        {(["away", "home"] as const).map((v) => (
          <label key={v}>
            <input type="radio" name="homeAway" checked={state.homeAway === v} disabled={started} onChange={() => setHomeAway(v)} />
            {v === "away" ? "先攻" : "後攻"}
          </label>
        ))}
        {started && <span className={s.note}>（打席の入力後は変えられません）</span>}
      </div>
      <p className={s.when}>
        {started ? `この変更は ${board.inning}回${board.half === "top" ? "表" : "裏"} の ${board.order} 番目の打席の前から有効になります` : "スタメンを入力してください"}
      </p>

      <h2 className={s.h}>打順</h2>
      {batting.map((e) => (
        <div key={`b${e.order}`} className={s.row}>
          <span className={s.ord}>{e.order}</span>
          {playerSelect(e)}
          {posSelect(e, true)}
          <button type="button" className={s.icon} onClick={() => move(e, -1)} aria-label="上へ">↑</button>
          <button type="button" className={s.icon} onClick={() => move(e, 1)} aria-label="下へ">↓</button>
          <button type="button" className={s.icon} onClick={() => update(rows.filter((r) => r !== e))} aria-label="削除">×</button>
        </div>
      ))}
      <button type="button" className={s.add} onClick={() => update([...batting, { player_id: "", order: 0, position_id: "DH" }, ...fieldOnly])}>＋ 打順を追加</button>

      <h2 className={s.h}>守備のみ（打順に入らない）</h2>
      {fieldOnly.map((e, i) => (
        <div key={`f${i}`} className={s.row}>
          <span className={s.ord}>－</span>
          {playerSelect(e)}
          {posSelect(e, false)}
          <button type="button" className={s.icon} onClick={() => update(rows.filter((r) => r !== e))} aria-label="削除">×</button>
        </div>
      ))}
      <button type="button" className={s.add} onClick={() => update([...rows, { player_id: "", order: null, position_id: "1" }])}>＋ 守備のみを追加</button>

      {problems.length > 0 && <ul className={s.problems}>{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      {warnings.length > 0 && <ul className={s.warnings}>{warnings.map((p) => <li key={p}>{p}（このままでも反映できます）</li>)}</ul>}
      <div className={s.actions}>
        <button type="button" className={s.reset} disabled={!changed} onClick={() => setRows(current.length ? current : blank())}>元に戻す</button>
        <button type="button" className={s.apply} disabled={!changed || problems.length > 0 || rows.some((r) => !r.player_id)} onClick={() => setLineup(rows)}>反映</button>
      </div>

      {state.lineups.length > 0 && (
        <>
          <h2 className={s.h}>オーダーの履歴</h2>
          <ol className={s.history}>
            {state.lineups.map((v, i) => (
              <li key={i}>{i === 0 ? "試合開始" : `${v.effective_from.inning}回${v.effective_from.half === "top" ? "表" : "裏"} ${v.effective_from.before_order ? `${v.effective_from.before_order}番目の打席の前` : "の最初"}`}：{REASON[v.reason] ?? v.reason}</li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
