"use client";
// 入力画面の一番下(親指の位置)の欄。高さは固定(中身が変わっても、上の守備図や押す場所は動かない)。場面ごとに主役は1つ:
//  次のプレーを待つ間 = 直前の記録の1行と、記録の一覧への入口だけ。
//  候補が出ている間   = 候補(結果 ＋ そのあとの状況)と「確定」。たまに要るもの(失策・送球・特記・あとで確認)は、下に小さな入口で置く。
//  入口を押したとき   = その1つ(走者の行き先 / 失策 / 送球)だけに入れ替わり、終わると候補に戻る。
// 前の記録を直している間は色を変えて、新しい打席の入力ではないと分かるようにする。
import { BaseDiamond } from "@/components/BaseDiamond";
import { useDialog } from "@/components/DialogProvider";
import { applyMoves, buildPA, destChoices, type Dest } from "@/lib/flick/model";
import { ownHalfOf } from "@/lib/flick/game";
import { POS_LABEL } from "@/lib/flick/geometry";
import type { RecordRow, Sel } from "@/lib/flick/records";
import { BASE_WORD, DEST_WORD, duringWord, errorWord, isThrowError, resultWord, shortName, situationWords, throwsNote, throwsWord } from "@/lib/flick/words";
import { useScorebookCtx } from "./ScorebookContext";
import s from "./PlayPanel.module.css";

/** 候補のうち、いま直している1つ(null=候補そのものを見ている) */
export type Focus = { type: "runner"; id: string } | { type: "error"; index: number | null } | { type: "trace" } | null;

const POSITIONS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** 記録1件の1行(打者 / 結果 / そのあとの状況)。直前の1行と、記録の一覧で同じものを使う */
export function RecordLine({ row }: { row: RecordRow }) {
  return (
    <>
      <span className={s.lineWho}>{row.flagged ? "⚠ " : ""}{row.who}</span>
      <b className={s.lineResult}>{row.result}{row.runs ? ` ${row.runs}点` : ""}{row.errors ? <small> {row.errors}</small> : null}</b>
      <span className={s.lineSit}>{row.situation}</span>
    </>
  );
}

/** last=直前の記録(無ければ null) / onLog=記録の一覧を開く / onDetail=その記録の詳細を開く */
export function PlayPanel({ focus, setFocus, last, onLog, onDetail }: {
  focus: Focus; setFocus: (f: Focus) => void; last: RecordRow | null; onLog: () => void; onDetail: (sel: Sel) => void;
}) {
  const { state, pending, pendingBefore, nameOf, confirm, cancel, setMove, setMemo, toggleUnclear, addError, setError, removeError, removeDuring } = useScorebookCtx();
  const { promptText } = useDialog();

  if (!pending || !pendingBefore) {
    return (
      <div className={s.panel}>
        {last
          ? <button type="button" className={s.last} onClick={() => onDetail(last.sel)}><RecordLine row={last} /></button>
          : <p className={s.hint}>打球は飛んだ守備位置を、三振・四球・死球・犠打は打者を、押したまま指を動かして入れます。</p>}
        {last && <button type="button" className={s.toLog} onClick={onLog}>記録を見る ›</button>}
      </div>
    );
  }

  const d = pending.draft, t = pending.target, before = pendingBefore;
  const isPa = d.kind !== "during";
  const past = t.type !== "new";
  const cls = `${s.panel} ${s.cand} ${past ? s.past : ""}`;
  const who = `${before.inning}回${before.half === "top" ? "表" : "裏"}　${isPa ? `${before.slot ? `${before.slot}番 ` : ""}${shortName(nameOf(before.batter))}` : "打席中"}`;
  const tag = <span className={s.tag}>{who}{past ? "　修正" : ""}</span>;

  // 走者(か打者)の行き先を選ぶ
  if (focus?.type === "runner") {
    const m = d.moves.find((x) => x.runner_id === focus.id);
    if (m) {
      const label = (to: Dest) => (to === "stay" ? BASE_WORD[m.from!] : DEST_WORD[to]);
      return (
        <div className={cls}>
          <div className={s.head}>
            <b className={s.name}>{shortName(nameOf(m.runner_id))}</b>
            <span className={s.tag}>{m.from ? `${BASE_WORD[m.from]}走者` : "打者"}</span>
            <button type="button" className={s.ent} onClick={() => setFocus(null)}>戻る</button>
          </div>
          <div className={s.opts}>
            {destChoices(d, m).map((to) => (
              <button type="button" key={to} className={`${s.opt} ${m.to === to ? s.optOn : ""} ${to === "out" ? s.optOut : ""}`} onClick={() => { setMove(m.runner_id, to); setFocus(null); }}>{label(to)}</button>
            ))}
          </div>
        </div>
      );
    }
  }

  // 失策1件(誰の・悪送球かどうか)。index=null は、これから足す失策(守備位置を押した時点で足す)
  if (focus?.type === "error") {
    const k = focus.index, e = k === null ? null : d.errors[k];
    const isThrow = !!e && isThrowError(e.type);
    const pick = (pos: string) => { if (k === null) { addError(pos); setFocus({ type: "error", index: d.errors.length }); } else setError(k, { pos }); };
    return (
      <div className={cls}>
        <div className={s.head}>
          <b className={s.name}>失策</b>
          <span className={s.tag} />
          {k !== null && <button type="button" className={s.ent} onClick={() => { removeError(k); setFocus(null); }}>消す</button>}
          <button type="button" className={`${s.ent} ${s.entOk}`} onClick={() => setFocus(null)}>OK</button>
        </div>
        <div className={s.opts}>
          {POSITIONS.map((p) => <button type="button" key={p} className={`${s.opt} ${e?.pos === p ? s.optOn : ""}`} onClick={() => pick(p)}>{POS_LABEL[p]}</button>)}
        </div>
        <div className={s.opts}>
          <button type="button" className={`${s.opt} ${e && !isThrow ? s.optOn : ""}`} disabled={!e} onClick={() => setError(k!, { type: "fielding" })}>失策</button>
          <button type="button" className={`${s.opt} ${isThrow ? s.optOn : ""}`} disabled={!e} onClick={() => setError(k!, { type: "throwing" })}>悪送球</button>
        </div>
      </div>
    );
  }

  if (focus?.type === "trace") {
    return (
      <div className={cls}>
        <div className={s.head}>
          <b className={s.name}>送球</b>
          <span className={s.tag}>{d.sequence.length ? throwsWord(d.sequence) : "なし"}</span>
          <button type="button" className={s.ent} onClick={() => setFocus(null)}>戻る</button>
        </div>
      </div>
    );
  }

  // 候補: 結果 ＋ そのあとの状況
  const after = applyMoves(before, d.moves);
  const runs = d.moves.filter((m) => m.to === "home").length;
  const pa = isPa ? buildPA(before, { ownHalf: ownHalfOf(state.homeAway) }, d, []) : null;
  const result = pa ? resultWord(pa) : duringWord(d.event ?? "");
  const note = throwsNote(d);
  const canTrace = d.kind === "ground" || d.kind === "SH";
  return (
    <div className={cls}>
      <div className={s.head}>{tag}{note && <span className={s.note}>{note}</span>}</div>
      <div className={s.main}>
        <b className={s.result}>{result}{runs ? <span className={s.runs}> {runs}点</span> : null}</b>
        <span className={s.sit}>
          <BaseDiamond first={!!after.runners["1"]} second={!!after.runners["2"]} third={!!after.runners["3"]} outs={Math.min(after.outs, 2)} label={situationWords(after.outs, after.runners)} />
          {situationWords(after.outs, after.runners)}
        </span>
      </div>
      <div className={s.chips}>
        {d.errors.map((e, k) => (
          <button type="button" key={k} className={s.errChip} onClick={() => setFocus({ type: "error", index: k })}>{errorWord(e)}</button>
        ))}
        {d.unclear && <span className={s.mark}>⚠ あとで確認</span>}
        {d.memo && <span className={s.mark}>特記　{d.memo}</span>}
      </div>
      <button type="button" className={s.confirm} onClick={confirm}>確定</button>
      <div className={s.ents}>
        <button type="button" className={s.ent} onClick={cancel}>取消</button>
        {isPa && <button type="button" className={s.ent} onClick={() => setFocus({ type: "error", index: null })}>＋失策</button>}
        {canTrace && <button type="button" className={s.ent} onClick={() => setFocus({ type: "trace" })}>送球</button>}
        {(
          <button type="button" className={s.ent} onClick={async () => {
            const v = await promptText({ title: "特記事項", body: "特殊なプレーの補足を書いてください（AI集計が読んで整合させます）。", defaultValue: d.memo, confirmLabel: "保存" });
            if (v !== null) setMemo(v);
          }}>特記</button>
        )}
        {isPa && <button type="button" className={s.ent} onClick={toggleUnclear}>あとで確認</button>}
        {!isPa && t.type === "during" && <button type="button" className={s.ent} onClick={removeDuring}>この記録を消す</button>}
      </div>
    </div>
  );
}
