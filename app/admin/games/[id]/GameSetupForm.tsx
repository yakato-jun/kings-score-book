"use client";
import { useMemo, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useUnsavedGuard } from "@/components/useUnsavedGuard";

/**
 * 出欠と試合情報を、1つの「保存」でまとめて保存するフォーム。出欠を先に置く(試合のたびに触るのは出欠で、
 * 試合情報は作成時に入れてあるため)。
 * 試合情報の書き換え・出欠の移動・助っ人の追加を、どの順番でやってもよく、最後に保存を1回押す。
 * (以前は 試合情報 / 出欠 / 助っ人の追加 が別々の保存で、片方を保存すると他方の未保存の変更が消えるため、
 *  先に保存しないと次の操作ができなかった)
 *
 * - 出欠: 出席グループ／欠席グループの2列。名前を押すと反対へ移る。出席=この試合に参加(participants 在籍)。
 *   保存時は出席者を att-<player_id>=1 で送る(欠席=送らない)。
 * - 助っ人: 名前の後ろに印を付け、正選手の後ろに並べる。新しい助っ人は名前を入れて「追加」すると出席の列に
 *   並び(まだ保存前)、保存のときに選手マスタ(種別=助っ人)へ登録される。new_guest=<名前> で送る。
 * - 未保存の変更がある間は、ブラウザの離脱とタブ切り替えで破棄の確認が出る(useUnsavedGuard)。
 *
 * 保存に成功すると、親が key(公開版の世代)を変えてこの部品を作り直す＝画面の状態は保存後の内容から始まる。
 * 保存に失敗したとき(競合など)は作り直されないので、入力した内容は画面に残る。
 */
const isGuest = (t?: string) => (t ?? "").trim() === "guest";

export function GameSetupForm({
  action,
  meta,
  players,
  presentIds,
  disabled,
}: {
  action: (formData: FormData) => Promise<void>;
  meta: ReactNode; // 試合情報の入力欄(サーバー側で組んだもの)
  players: { id: string; name: string; type?: string }[];
  presentIds: string[];
  disabled: boolean; // 未確定の集計結果がある間は保存できない
}) {
  const [present, setPresent] = useState<Set<string>>(() => new Set(presentIds));
  const [newGuests, setNewGuests] = useState<string[]>([]); // まだ選手マスタにいない助っ人(保存のときに登録する)
  const [guestName, setGuestName] = useState("");
  const [showGuests, setShowGuests] = useState(false); // 欠席の列に、登録済みの助っ人も出すか
  const [metaDirty, setMetaDirty] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const initial = useMemo(() => new Set(presentIds), [presentIds]);
  const attDirty = newGuests.length > 0 || present.size !== initial.size || [...present].some((id) => !initial.has(id));
  const changed = metaDirty || attDirty;
  useUnsavedGuard(changed && !submitted);

  const move = (id: string, toPresent: boolean) => {
    setSubmitted(false);
    setPresent((s) => {
      const n = new Set(s);
      if (toPresent) n.add(id);
      else n.delete(id);
      return n;
    });
  };
  const addGuest = () => {
    const nm = guestName.trim();
    if (!nm) return;
    setSubmitted(false);
    const existing = players.find((p) => p.name === nm);
    if (existing) move(existing.id, true); // 同じ名前の人が登録済みなら、その人を出席にする(二重に登録しない)
    else if (!newGuests.includes(nm)) setNewGuests((g) => [...g, nm]);
    setGuestName("");
  };

  // 正選手が先、助っ人が後(それぞれの中は元の並び)
  const ordered = [...players.filter((p) => !isGuest(p.type)), ...players.filter((p) => isGuest(p.type))];
  const presentList = ordered.filter((p) => present.has(p.id));
  // 欠席の列の助っ人は、表示を入れたときだけ出す。この画面で外した直後の助っ人は出し続ける(戻せるように)
  const absentList = ordered.filter((p) => !present.has(p.id) && (showGuests || !isGuest(p.type) || initial.has(p.id)));
  const mark = (p: { type?: string }) => (isGuest(p.type) ? <span className="attguest">助っ人</span> : null);

  return (
    <form action={action} onSubmit={() => setSubmitted(true)}>
      <h2>出欠</h2>
      <p className="muted">出席＝この試合に参加 / 欠席＝不参加。名前を押すと反対のグループへ移ります。助っ人もここで追加します。</p>
      {presentList.map((p) => <input key={p.id} type="hidden" name={`att-${p.id}`} value="1" />)}
      {newGuests.map((nm) => <input key={nm} type="hidden" name="new_guest" value={nm} />)}
      <div className="attcols">
        <div className="attcol">
          <h3>出席 <span className="muted">{presentList.length + newGuests.length}人</span></h3>
          <p className="attcolhint muted">押すと欠席へ →</p>
          <div className="attpills">
            {presentList.map((p) => (
              <button type="button" key={p.id} className={`attpill present${isGuest(p.type) ? " guest" : ""}`} onClick={() => move(p.id, false)} disabled={disabled}>
                {p.name}{mark(p)}
              </button>
            ))}
            {newGuests.map((nm) => (
              <button type="button" key={nm} className="attpill present guest" onClick={() => setNewGuests((g) => g.filter((x) => x !== nm))} disabled={disabled} title="押すと追加を取り消します">
                {nm}<span className="attguest">助っ人・新規</span>
              </button>
            ))}
            {presentList.length + newGuests.length === 0 && <span className="muted">（なし）</span>}
          </div>
        </div>
        <div className="attcol">
          <h3>欠席 <span className="muted">{absentList.length}人</span></h3>
          <p className="attcolhint muted">← 押すと出席へ</p>
          <div className="attpills">
            {absentList.map((p) => (
              <button type="button" key={p.id} className={`attpill absent${isGuest(p.type) ? " guest" : ""}`} onClick={() => move(p.id, true)} disabled={disabled}>
                {p.name}{mark(p)}
              </button>
            ))}
            {absentList.length === 0 && <span className="muted">（なし）</span>}
          </div>
        </div>
      </div>
      <div className="attguestadd">
        <label className="chk">
          <input type="checkbox" checked={showGuests} onChange={(e) => setShowGuests(e.target.checked)} />
          登録済みの助っ人を欠席の列に出す
        </label>
        <span className="attguestnew">
          <input
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addGuest(); } }} // Enter でフォーム全体を送信しない
            placeholder="新しい助っ人の名前"
            aria-label="新しい助っ人の名前"
            disabled={disabled}
          />
          <button type="button" className="db-act" onClick={addGuest} disabled={disabled || !guestName.trim()}>追加</button>
        </span>
      </div>


      <h2>試合情報</h2>
      <div className="adminform" onInput={() => { setMetaDirty(true); setSubmitted(false); }} onChange={() => { setMetaDirty(true); setSubmitted(false); }}>
        {meta}
      </div>

      <SaveBar disabled={disabled} changed={changed} />
    </form>
  );
}

/** 保存(1つだけ)。送信中は押せなくして「保存しています…」と出す(二度押しで助っ人を二重に登録しないため) */
function SaveBar({ disabled, changed }: { disabled: boolean; changed: boolean }) {
  const { pending } = useFormStatus();
  return (
    <div className={`savebar${changed || pending ? " dirty" : ""}`}>
      <span>{disabled ? "未確定の集計結果がある間は保存できません（上の案内参照）" : pending ? "保存しています…" : changed ? "保存していない変更があります" : "変更はありません"}</span>
      <button disabled={disabled || pending || !changed}>保存</button>
    </div>
  );
}
