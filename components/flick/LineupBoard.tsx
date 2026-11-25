"use client";
// 自軍のオーダー。プルダウンは使わず、押すだけで組む・直す。変更はその場で反映する(「反映」は無い。「1つ戻す」で戻せる)。
// - 候補の選手を押すと、打順の最後に入る(押した順が打順)。続けて守備位置を押す。
// - 並んでいる選手を押して選び、別の並んでいる選手を押すと守備位置の入れ替え、候補(控え)を押すと交代(打順と守備位置を引き継ぐ)。
// 候補は出席者(この試合の参加者)を先に出す。出席にしていない選手も選べ、選ぶとこの試合の参加者に加わる。
// 試合前はスタメンを直し、試合中は次の打席の前から有効な変更になる(useScorebook の setLineup)。
// オーダーの画面と、入力画面の「交代」で、同じこの部品を使う。
import { useState } from "react";
import { POS_LABEL } from "@/lib/flick/geometry";
import { FIELD_POSITIONS, lineupWarnings, pidOfMaster, renumber, type OrderEntry } from "@/lib/flick/lineup";
import type { PositionId } from "@/lib/types/v2";
import { useScorebookCtx } from "./ScorebookContext";
import s from "./LineupBoard.module.css";

// 変更の種類の表示名。公開版から読んだ版には、過去の集計が付けた種類名も入っている
const REASON: Record<string, string> = {
  start: "スタメン", substitution: "選手交代", defensive_change: "守備変更", position_change: "守備変更",
  batting_order_change: "打順変更", order_change: "打順変更", dh_release: "DH解除", ejection: "退場",
};
const posWord = (p: PositionId | null) => (p == null ? "―" : p === "DH" ? "指" : POS_LABEL[String(p)] ?? String(p));

/** compact=入力画面の「交代」で出すとき(先攻・後攻と履歴を省く) */
export function LineupBoard({ compact = false }: { compact?: boolean }) {
  const { state, board, nameOf, masters, setLineup, addRoster, setHomeAway } = useScorebookCtx();
  const [sel, setSel] = useState<string | null>(null); // 選んでいる(並んでいる)選手
  const entries = state.lineups.at(-1)?.entries ?? [];
  const batting = entries.filter((e) => e.order != null).sort((a, b) => a.order! - b.order!);
  const fieldOnly = entries.filter((e) => e.order == null);
  const started = state.pas.length > 0;
  const selected = entries.find((e) => e.player_id === sel) ?? null;

  /** 並び(打順のある人 → 守備のみの人)を反映する。打順は並び順に振り直す */
  const apply = (bat: OrderEntry[], fld: OrderEntry[]) => setLineup(renumber([...bat, ...fld]));
  const patch = (pid: string, p: Partial<OrderEntry>) => { const f = (e: OrderEntry) => (e.player_id === pid ? { ...e, ...p } : e); apply(batting.map(f), fieldOnly.map(f)); };

  // 候補: 並んでいない選手。出席者(参加者になっているマスタ選手)を先に、残りは出すときだけ
  const inLineup = new Set(entries.map((e) => e.player_id));
  const attending = new Set(state.participants.flatMap((p) => (p.link.kind === "roster" ? [p.link.player_id] : [])));
  const free = masters.filter((m) => !inLineup.has(pidOfMaster(state.participants, m.id)));
  const bench = free.filter((m) => attending.has(m.id));
  const others = free.filter((m) => !attending.has(m.id));
  const [showOthers, setShowOthers] = useState(false);
  const masterOf = (pid: string) => { const p = state.participants.find((x) => x.id === pid); return p?.link.kind === "roster" ? p.link.player_id : pid.startsWith("r-") ? pid.slice(2) : pid; };

  const tapCandidate = (masterId: string) => {
    const pid = pidOfMaster(state.participants, masterId);
    addRoster(masterId);
    if (selected) { // 交代: 選んでいる選手の打順と守備位置を、そのまま引き継ぐ
      const f = (e: OrderEntry) => (e.player_id === selected.player_id ? { ...e, player_id: pid } : e);
      apply(batting.map(f), fieldOnly.map(f));
      setSel(null);
      return;
    }
    // 打順の最後に入れて、そのまま選ぶ(続けて守備位置を押せる)
    apply([...batting, { player_id: pid, order: batting.length + 1, position_id: null }], fieldOnly);
    setSel(pid);
  };
  const tapRow = (pid: string) => {
    if (!selected) { setSel(pid); return; }
    if (selected.player_id === pid) { setSel(null); return; }
    // 守備位置の入れ替え
    const other = entries.find((e) => e.player_id === pid)!;
    const f = (e: OrderEntry) => (e.player_id === selected.player_id ? { ...e, position_id: other.position_id } : e.player_id === pid ? { ...e, position_id: selected.position_id } : e);
    apply(batting.map(f), fieldOnly.map(f));
    setSel(null);
  };
  const tapPos = (pos: PositionId | null) => {
    if (!selected) return;
    // 守備位置 1〜9 に先客がいれば、入れ替える(先客は、選んでいる選手の元の守備位置へ)。指名打者・なし は何人いてもよい
    const holder = pos != null && pos !== "DH" ? entries.find((e) => e.position_id === pos && e.player_id !== selected.player_id) : undefined;
    const f = (e: OrderEntry) => (e.player_id === selected.player_id ? { ...e, position_id: pos } : holder && e.player_id === holder.player_id ? { ...e, position_id: selected.position_id } : e);
    apply(batting.map(f), fieldOnly.map(f));
    setSel(null);
  };
  const move = (d: -1 | 1) => {
    if (!selected) return;
    const i = batting.findIndex((e) => e.player_id === selected.player_id), j = i + d;
    if (i < 0 || j < 0 || j >= batting.length) return;
    const b = [...batting];
    [b[i], b[j]] = [b[j], b[i]];
    apply(b, fieldOnly);
  };
  const toggleBatting = () => {
    if (!selected) return;
    if (selected.order != null) apply(batting.filter((e) => e.player_id !== selected.player_id), [...fieldOnly, { ...selected, order: null }]);
    else apply([...batting, { ...selected, order: batting.length + 1 }], fieldOnly.filter((e) => e.player_id !== selected.player_id));
  };
  const remove = () => {
    if (!selected) return;
    apply(batting.filter((e) => e.player_id !== selected.player_id), fieldOnly.filter((e) => e.player_id !== selected.player_id));
    setSel(null);
  };

  const row = (e: OrderEntry) => (
    <button type="button" key={e.player_id} className={`${s.row} ${sel === e.player_id ? s.rowOn : ""}`} onClick={() => tapRow(e.player_id)}
      data-master={masterOf(e.player_id)} data-order={e.order ?? ""} data-pos={e.position_id ?? ""}>
      <span className={s.ord}>{e.order ?? "―"}</span>
      <span className={s.name}>{nameOf(e.player_id)}</span>
      <span className={`${s.posTag} ${e.position_id == null ? s.posNone : ""}`}>{posWord(e.position_id)}</span>
    </button>
  );
  const pill = (m: { id: string; name: string; type?: string }) => (
    <button type="button" key={m.id} className={`${s.pill} ${m.type === "guest" ? s.guest : ""}`} onClick={() => tapCandidate(m.id)} data-master={m.id}>
      {m.name}{m.type === "guest" && <small>助っ人</small>}
    </button>
  );
  const warnings = lineupWarnings(entries);

  return (
    <div className={s.wrap}>
      {!compact && (
        <div className={s.sides}>
          <span>N-KINGS は</span>
          {(["away", "home"] as const).map((v) => (
            <button type="button" key={v} className={`${s.side} ${state.homeAway === v ? s.sideOn : ""}`} disabled={started} onClick={() => setHomeAway(v)} data-side={v}>{v === "away" ? "先攻" : "後攻"}</button>
          ))}
          {started && <span className={s.note}>（打席の入力後は変えられません）</span>}
        </div>
      )}
      <p className={s.when}>{started ? `この変更は ${board.inning}回${board.half === "top" ? "表" : "裏"} の ${board.order} 番目の打席の前から有効になります。` : "スタメンを組みます。"}</p>

      <div className={s.rows}>
        {batting.map(row)}
        {fieldOnly.length > 0 && <p className={s.sub}>守備のみ（打順に入らない）</p>}
        {fieldOnly.map(row)}
        {entries.length === 0 && <p className={s.note}>下の選手を、打順の順に押してください。押した順が打順になります。</p>}
      </div>

      {/* 選んでいる選手への操作(場所は固定) */}
      <div className={s.tools}>
        <p className={s.guide}>
          {selected
            ? <><b>{nameOf(selected.player_id)}</b> を選択中：守備位置を押す／入れ替える相手を押す／下の控えを押すと交代</>
            : entries.length ? "並んでいる選手を押すと、守備位置の変更・入れ替え・交代ができます。下の選手を押すと、打順の最後に入ります。" : "　"}
        </p>
        <div className={s.posbtns}>
          {FIELD_POSITIONS.map((p) => (
            <button type="button" key={p} className={`${s.posbtn} ${selected?.position_id === p ? s.posOn : ""} ${entries.some((e) => e.position_id === p) ? s.posUsed : ""}`} disabled={!selected} onClick={() => tapPos(p as PositionId)} data-pos={p}>{POS_LABEL[p]}</button>
          ))}
          <button type="button" className={`${s.posbtn} ${selected?.position_id === "DH" ? s.posOn : ""}`} disabled={!selected} onClick={() => tapPos("DH" as PositionId)} data-pos="DH">指</button>
          <button type="button" className={s.posbtn} disabled={!selected} onClick={() => tapPos(null)} data-pos="none">なし</button>
        </div>
        <div className={s.rowacts}>
          <button type="button" disabled={!selected || selected.order == null} onClick={() => move(-1)} data-act="up">↑ 打順を上へ</button>
          <button type="button" disabled={!selected || selected.order == null} onClick={() => move(1)} data-act="down">↓ 下へ</button>
          <button type="button" disabled={!selected} onClick={toggleBatting} data-act="batting">{selected?.order == null && selected ? "打順に入れる" : "守備のみにする"}</button>
          <button type="button" disabled={!selected} onClick={remove} data-act="remove">外す</button>
        </div>
      </div>

      <p className={s.sub}>{selected ? "控え（押すと、選んでいる選手と交代）" : "選手（押すと打順に入る）"}</p>
      <div className={s.pills}>
        {bench.map(pill)}
        {bench.length === 0 && others.length > 0 && !showOthers && <span className={s.note}>出席者は全員並んでいます。</span>}
      </div>
      {others.length > 0 && (
        <>
          <button type="button" className={s.more} onClick={() => setShowOthers((v) => !v)} data-act="others">{showOthers ? "▲ 出席にしていない選手を隠す" : `▼ 出席にしていない選手も出す（${others.length}人）`}</button>
          {showOthers && <div className={s.pills}>{[...others.filter((m) => m.type !== "guest"), ...others.filter((m) => m.type === "guest")].map(pill)}</div>}
        </>
      )}

      {warnings.length > 0 && entries.length > 0 && (
        <p className={s.warn}>空いている守備位置：{FIELD_POSITIONS.filter((p) => !entries.some((e) => e.position_id === p)).map((p) => POS_LABEL[p]).join("・")}</p>
      )}

      {!compact && state.lineups.length > 0 && (
        <>
          <p className={s.sub}>オーダーの履歴</p>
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
