"use client";
// フリック入力の「AI集計」。構造化情報をノート(自由文と同じ書き方の文章)にして、自由文と同じ集計の入口(/api/aggregate)へ渡す。
// 集計後の流れ(未確定の集計結果 → プレビューで確認 → 確定)は「AI入力」と同じ。
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useDialog } from "@/components/DialogProvider";
import { flickNote } from "@/lib/flick/note";
import { hasChanges, paKey } from "@/lib/flick/input";
import { useScorebookCtx } from "./ScorebookContext";
import s from "./FlickSubmit.module.css";

type Flag = { inning: number; half: "top" | "bottom"; order: number; detail: string };
type Status = { status?: string; flags?: Flag[]; clarification?: string | null; hasDraft?: boolean; error?: string };

const POLL_MS = 2000;
const CAP_MS = 200_000; // サーバ側の集計の上限(170秒)より少し長く待つ

export function FlickSubmit({ gameId }: { gameId: string }) {
  const { state, base, input, saveState, flush, nameOf, masters } = useScorebookCtx();
  const router = useRouter();
  const { confirm } = useDialog();
  const [status, setStatus] = useState("idle");
  const [flags, setFlags] = useState<Flag[]>([]);
  const [clarification, setClarification] = useState<string | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [error, setError] = useState("");
  const pollT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = status === "pending" || status === "running";

  const note = flickNote(base, state, nameOf, masters);
  const baseKeys = new Set(base.plate_appearances.map(paKey));
  const edited = input.pas.filter((p) => baseKeys.has(paKey(p))).length;
  const added = input.pas.length - edited;
  const ready = hasChanges(input) && !state.draft && state.during.length === 0;

  function stopPoll() { if (pollT.current) { clearTimeout(pollT.current); pollT.current = null; } }
  async function refresh(): Promise<Status> {
    try {
      const st: Status = await fetch(`/api/aggregate/status?gameId=${gameId}`).then((x) => x.json());
      setStatus(st.status ?? "idle"); setFlags(st.flags ?? []); setClarification(st.clarification ?? null); setHasDraft(!!st.hasDraft);
      if (st.error) setError(st.error);
      return st;
    } catch (e) { setError(String(e)); return { status: "error" }; }
  }
  function poll(startedAt: number) {
    pollT.current = setTimeout(async () => {
      if (Date.now() - startedAt > CAP_MS) { setError("集計がタイムアウトしました"); stopPoll(); return; }
      const st = await refresh();
      if (st.status === "pending" || st.status === "running") { poll(startedAt); return; }
      stopPoll();
      // 集計できて、AIからの確認が無ければ、そのままプレビューへ(確認・確定はプレビューで行う)
      if (st.status === "done" && st.hasDraft && !st.clarification) router.push(`/games/${gameId}?preview=1`);
    }, POLL_MS);
  }
  useEffect(() => {
    void refresh().then((st) => { if (st.status === "pending" || st.status === "running") poll(Date.now()); });
    return stopPoll;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function aggregate() {
    setError(""); setFlags([]); setClarification(null);
    if (hasDraft) {
      const go = await confirm({ title: "AI集計結果を作り直す", body: "AI集計結果（未確定）を破棄して、今のフリック入力の内容から作り直します。入力した内容はそのまま残ります。よろしいですか？", confirmLabel: "作り直す", danger: true });
      if (!go) return;
    }
    if (!(await flush())) { setError("入力内容の保存に失敗しました。通信を確認して、もう一度お試しください。"); return; }
    if (hasDraft) {
      try {
        const dr = await fetch("/api/games/discard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ gameId }) }).then((x) => x.json());
        if (dr?.error) { setError("前のAI集計結果（未確定）の破棄に失敗しました: " + dr.error); return; }
      } catch (e) { setError("前のAI集計結果（未確定）の破棄に失敗しました: " + String(e)); return; }
      setHasDraft(false);
    }
    try {
      const r = await fetch("/api/aggregate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ gameId, text: note }) }).then((x) => x.json());
      if (r.error) { setError(r.error); return; }
      setStatus("running"); stopPoll(); poll(Date.now());
    } catch (e) { setError(String(e)); }
  }

  const ih = (f: Flag) => `${f.inning}回${f.half === "top" ? "表" : "裏"}#${f.order}`;
  return (
    <div className={s.wrap}>
      {hasDraft && (
        <div className="draftnotice">
          <span className="dn-label">未確定のAI集計結果があります（フリック入力の内容は残っています）。プレビューで確認して確定するか、入力を直して「AI集計（作り直す）」を押すと作り直せます。</span>
          <button className="dn-act" onClick={() => router.push(`/games/${gameId}?preview=1`)}>プレビューで確認 →</button>
        </div>
      )}
      <p className="muted">
        {base.plate_appearances.length > 0 || (base.lineup_snapshots ?? []).length > 0
          ? "この試合には公開済みの記録があります。公開版に対して直した分・足した分だけを集計します。"
          : "フリック入力の内容（オーダーと打席）をAIに渡して集計します。"}
      </p>
      <ul className={s.counts}>
        <li>打席：追加 {added}・修正 {edited}</li>
        <li>オーダー：{input.lineups.length ? `変更 ${input.lineups.length} 回分` : "変更なし"}</li>
        {input.home_away && <li>先攻・後攻：{input.home_away === "away" ? "先攻" : "後攻"}</li>}
      </ul>
      {state.during.length > 0 && <p className={s.warn}>打席の途中です（打席中の走塁が未確定）。打席を確定してから集計してください。</p>}
      {state.draft && <p className={s.warn}>確定していない入力があります。入力の画面で確定するか取り消してください。</p>}
      <div className="notebar">
        <button onClick={aggregate} disabled={busy || !ready}>{busy ? "集計中…" : hasDraft ? "AI集計（作り直す）" : "AI集計"}</button>
        <span className="muted">
          {saveState === "saving" ? "保存中…" : saveState === "error" ? "⚠ 保存に失敗" : "保存済み"}
          {busy ? "／集計しています（このまま開いておいてください）" : !hasChanges(input) ? "／集計する内容がありません" : ""}
        </span>
      </div>
      {error && <div className="loss">エラー: {error}</div>}
      {hasDraft && flags.length > 0 && (
        <div className="proposals">
          <h2>要確認（不明瞭）{new Set(flags.map((f) => `${f.inning}-${f.half}-${f.order}`)).size}打席</h2>
          <ul>{flags.map((f, i) => (
            <li key={i}><a href={`/games/${gameId}/text?preview=1#pa-${f.inning}-${f.half}-${f.order}`} target="_blank" rel="noreferrer">{ih(f)}</a>：{f.detail}</li>
          ))}</ul>
        </div>
      )}
      {clarification && (
        <div className="proposals">
          <h2>AIからの確認</h2>
          <p className="muted">解析が確定できなかった点です。入力を直して、もう一度「AI集計」してください。</p>
          <p className="clarify">{clarification}</p>
        </div>
      )}
      {note && (
        <details className={s.note}>
          <summary>AIに渡すノートを見る</summary>
          <pre>{note}</pre>
        </details>
      )}
    </div>
  );
}
