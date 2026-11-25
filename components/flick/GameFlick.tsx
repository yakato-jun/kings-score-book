"use client";
// 試合編集の「フリック入力」タブの枠。画面を開くたびに、下敷きの試合と保存済みの構造化情報をサーバーから取り、
// そこから状態を作る。変更は自動で保存する。
// 送れていない入力は端末(localStorage)にも残す。通信が切れている間も入力を続けられ、開き直したときに復元して送り直す。
// 正本はサーバー。端末に残すのは「まだ送れていない分」だけで、送れたら消す。
// ★データを props(サーバーで描いた枠)で受け取らない: 枠はブラウザ側で使い回されるため、タブを移って戻ったときに
//   古い内容で画面が作られ、入力が消えて見える(そのまま入力すると、古い内容で上書きもされる)。
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { GameDoc } from "@/lib/types/v2";
import type { FlickInput } from "@/lib/flick/input";
import type { MasterPlayer } from "@/lib/flick/lineup";
import { SaveConflictError, ScorebookProvider, useScorebookCtx } from "./ScorebookContext";
import { FlickTabs } from "./FlickTabs";
import s from "./GameFlick.module.css";

interface Loaded { base: GameDoc; input: FlickInput | null; rev: number; masters: MasterPlayer[] }
/** 端末に残す、送れていない入力。rev=その入力の元になったサーバーの版 */
interface Unsent { rev: number; input: FlickInput; at: string }

const keyOf = (gameId: string) => `kings-flick-unsent:${gameId}`;
// localStorage は使えないことがある(プライベートブラウズ・容量超過)。そのときは端末に残せないだけで、入力と保存は続ける
function readUnsent(gameId: string): Unsent | null {
  try { const v = localStorage.getItem(keyOf(gameId)); return v ? (JSON.parse(v) as Unsent) : null; } catch { return null; }
}
function writeUnsent(gameId: string, v: Unsent | null): void {
  try { if (v) localStorage.setItem(keyOf(gameId), JSON.stringify(v)); else localStorage.removeItem(keyOf(gameId)); } catch { /* 残せない */ }
}

export function GameFlick({ gameId, children }: { gameId: string; children: ReactNode }) {
  const href = `/admin/games/${gameId}/flick`;
  const [data, setData] = useState<(Loaded & { unsent: boolean }) | null>(null);
  // 端末の未送信の入力と、サーバーの内容が食い違っている(別の画面が先に保存した)とき: どちらを使うか選んでもらう
  const [choice, setChoice] = useState<{ server: Loaded; local: Unsent } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0); // 読み込み直しのたびに進める(状態を作り直す)
  const rev = useRef(0); // 保存先の版。保存のたびにサーバーから受け取って進める

  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    setChoice(null);
    fetch(`/api/flick?gameId=${encodeURIComponent(gameId)}`, { cache: "no-store" })
      .then(async (res) => {
        const j = await res.json();
        if (!alive) return;
        if (!res.ok) { setError(j.error ?? "読み込めませんでした"); return; }
        const server = j as Loaded;
        rev.current = server.rev;
        const local = readUnsent(gameId);
        if (!local || JSON.stringify(local.input) === JSON.stringify(server.input)) { writeUnsent(gameId, null); setData({ ...server, unsent: false }); return; }
        // 端末に未送信の入力がある。元にした版がサーバーと同じなら、そのまま復元して送り直す
        if (local.rev === server.rev) { setData({ ...server, input: local.input, unsent: true }); return; }
        setChoice({ server, local });
      })
      .catch(() => { if (alive) setError("読み込めませんでした。通信を確認してください。"); });
    return () => { alive = false; };
  }, [gameId, round]);

  const save = async (input: FlickInput, leaving: boolean): Promise<void> => {
    // leaving=画面を離れる直前の保存。keepalive で最後まで送り切る(keepalive は送れる大きさに上限があるので、このときだけ使う)
    const res = await fetch("/api/flick", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ gameId, input, rev: rev.current }), keepalive: leaving });
    if (res.status === 409) throw new SaveConflictError();
    if (!res.ok) throw new Error("保存に失敗しました");
    rev.current = ((await res.json()) as { rev: number }).rev;
  };
  const reload = () => setRound((n) => n + 1);
  const journal = (input: FlickInput | null) => writeUnsent(gameId, input ? { rev: rev.current, input, at: new Date().toISOString() } : null);

  // サイトのヘッダと試合編集の見出し・タブは、この画面では隠す(GameFlick.module.css)。戻り口と試合名・保存の状態を1行で出す
  const bar = (status: ReactNode) => (
    <div className={s.bar}>
      <Link href={`/admin/games/${gameId}`}>← 出欠・試合の管理</Link>
      <span className={s.title}>{data ? `${data.base.game.date.slice(5).replace("-", "/")} ${data.base.game.opponent}` : ""}</span>
      {status}
    </div>
  );
  if (choice) {
    const n = (i: FlickInput | null) => `${i?.pas.length ?? 0} 打席`;
    return (
      <div className={s.root}>
        {bar(null)}
        <div className={s.loaderr}>
          <p>この端末に、送れていない入力が残っています（{n(choice.local.input)}・{new Date(choice.local.at).toLocaleString("ja-JP")}）。その間に、ほかの画面でこの試合の入力が更新されています（{n(choice.server.input)}）。どちらを使いますか。</p>
          <p>
            <button type="button" onClick={() => { setChoice(null); setData({ ...choice.server, input: choice.local.input, unsent: true }); }}>この端末の内容を使う</button>
            <button type="button" onClick={() => { writeUnsent(gameId, null); setChoice(null); setData({ ...choice.server, unsent: false }); }}>ほかの画面の内容を使う</button>
          </p>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className={s.root}>
        {bar(null)}
        {error
          ? <p className={s.loaderr}>{error} <button type="button" onClick={reload}>もう一度読み込む</button></p>
          : <p className={s.loading}>保存済みの内容を読み込んでいます…</p>}
      </div>
    );
  }
  return (
    <ScorebookProvider key={round} base={data.base} initialInput={data.input} unsent={data.unsent} masters={data.masters} href={href} save={save} journal={journal}>
      <div className={s.root}>
        {bar(<SaveStatus />)}
        <Conflict onReload={reload} />
        <FlickTabs href={href} />
        <div className={s.body}>{children}</div>
      </div>
    </ScorebookProvider>
  );
}

/** 保存の状態。入力した内容がサーバーに保存されたかを、どの画面でも見えるようにする */
function SaveStatus() {
  const { saveState, flush } = useScorebookCtx();
  if (saveState === "saving") return <span className={s.save}>保存中…</span>;
  // 送れていない間も、内容は端末に残っている。通信が戻れば自動で送り直す(押せばすぐ送り直す)
  if (saveState === "error") return <button type="button" className={`${s.save} ${s.saveerr}`} onClick={() => void flush()}>⚠ 未送信（端末に保存）</button>;
  if (saveState === "conflict") return <span className={`${s.save} ${s.saveerr}`}>⚠ 保存を止めています</span>;
  return <span className={`${s.save} ${s.saved}`}>✓ 保存済み</span>;
}

/** ほかの画面(別の端末・別のタブ)が先に保存していたとき: この画面からは保存せず、読み込み直しを促す */
function Conflict({ onReload }: { onReload: () => void }) {
  const { saveState } = useScorebookCtx();
  if (saveState !== "conflict") return null;
  return (
    <p className={s.loaderr}>
      ほかの画面でこの試合の入力が更新されています。この画面の最後の操作は保存していません。
      <button type="button" onClick={onReload}>最新の内容を読み込む</button>
    </p>
  );
}
