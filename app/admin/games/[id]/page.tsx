import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { loadGame, loadWorking, publicGen, GenConflictError } from "@/lib/db/games";
import { deletePlayer } from "@/lib/db/players";
import { upsertGameMeta, setAttendance, removeParticipant } from "@/lib/ops/games";
import { unresolvedUnclear } from "@/lib/ops/validate";
import { listPlayers, createGuestPlayer } from "@/lib/ops/players";
import { loadPlayers } from "@/lib/db/players";
import { docNameResolver } from "@/lib/names";
import { DraftBlockNotice } from "@/components/DraftBlockNotice";
import { DeleteGameButton } from "./DeleteGameButton";
import { GameSetupForm } from "./GameSetupForm";
import { ResultOverride } from "./ResultOverride";
import { GuardedActionForm } from "@/components/FormGuards";
import { draftRaceMsg } from "@/lib/draft-msg";
import type { GameResult } from "@/lib/types/v2";
import { requireHiddenAccess } from "@/lib/hidden-gate";

export const dynamic = "force-dynamic";

export default async function GameEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ conflict?: string; perr?: string }> }) {
  const { id } = await params;
  await requireHiddenAccess(id, `/admin/games/${id}`); // 非公開の試合は仮パスワードが要る(中身を読む前に止める)
  const sp = await searchParams;
  const conflict = sp.conflict; // 軸2: 手修正が楽観ロックで弾かれた直後の再描画(?conflict=1)
  const perr = sp.perr; // 参加者操作のエラー表示(参照ガード等)
  const doc = await loadGame(id);
  if (!doc) notFound();
  const players = await listPlayers();
  const playersMap = await loadPlayers();
  const nameOf = docNameResolver(doc, playersMap);
  const w = await loadWorking(id);
  const pubGen = await publicGen(id); // 手修正の楽観ロック基準(描画時の公開版gen)
  const unclear = (w?.doc.plate_appearances ?? []).filter((p) => unresolvedUnclear(p).length > 0).length;
  const hasDraft = w?.draft ?? false; // 下書きが居る間は手修正(メタ/出欠)を禁止
  const g = doc.game;
  const r = g.result;
  // §9: 出欠=participants。出席=participantsに在籍する roster 選手(guest は参加者一覧で管理)
  const parts = doc.participants ?? [];
  const presentRoster = parts.flatMap((p) => (p.link.kind === "roster" ? [p.link.player_id] : []));

  /**
   * 試合情報と出欠(助っ人の追加を含む)をまとめて保存する。変わった部分だけを公開版へ直接コミットする
   * (出欠 → 試合情報 の順。どちらも変わっていなければ何もしない)。下書きが割り込んでいたら楽観ロックで弾く。
   */
  async function saveAll(formData: FormData) {
    "use server";
    const cur = await loadGame(id);
    if (!cur) notFound();
    // --- 出欠: 出席者のみ在籍マーカーで送られる(欠席=送られない=setAttendanceが外す)。new_guest=新しい助っ人の名前
    const entries: { player_id: string }[] = [];
    for (const [k, v] of formData.entries()) {
      if (k.startsWith("att-") && v === "1") entries.push({ player_id: k.slice(4) });
    }
    const guestNames = [...new Set(formData.getAll("new_guest").map((v) => String(v).trim()).filter(Boolean))];
    const curRoster = new Set((cur.participants ?? []).flatMap((p) => (p.link.kind === "roster" ? [p.link.player_id] : [])));
    const attChanged = guestNames.length > 0 || entries.length !== curRoster.size || entries.some((e) => !curRoster.has(e.player_id));
    // --- 試合情報。「基本は導出・手入力は上書き」: 上書きチェックON かつ両スコア入力時だけ手入力 result を作る。
    //     OFF(=送信されない)なら result=null にして記録スコアからの導出に委ねる。
    const override = formData.get("override") != null;
    const our = String(formData.get("our_score") ?? "").trim();
    const their = String(formData.get("their_score") ?? "").trim();
    const ha = String(formData.get("home_away") ?? "");
    const result: GameResult | null =
      override && our !== "" && their !== ""
        ? {
            our_score: Number(our),
            their_score: Number(their),
            outcome: String(formData.get("outcome") ?? "win") as GameResult["outcome"],
            decided_by: String(formData.get("decided_by") ?? "regulation") as GameResult["decided_by"],
          }
        : null;
    const meta = {
      id,
      date: String(formData.get("date") ?? ""),
      opponent: String(formData.get("opponent") ?? "").trim(),
      league: String(formData.get("league") ?? "").trim() || null,
      home_away: ha === "home" || ha === "away" ? (ha as "home" | "away") : null,
      result,
    };
    const cr = cur.game.result;
    const sameResult = result == null ? cr == null
      : cr != null && cr.our_score === result.our_score && cr.their_score === result.their_score && cr.outcome === result.outcome && cr.decided_by === result.decided_by;
    const metaChanged = meta.date !== cur.game.date || meta.opponent !== cur.game.opponent || meta.league !== (cur.game.league ?? null)
      || meta.home_away !== (cur.game.home_away ?? null) || !sameResult;

    let q = "";
    const created: string[] = []; // この保存で登録した助っ人(出欠の保存に失敗したら取り消す＝選手マスタに残さない)
    let attDone = false;
    try {
      if (attChanged) {
        for (const nm of guestNames) {
          const gp = await createGuestPlayer(nm);
          created.push(gp.id);
          entries.push({ player_id: gp.id });
        }
        await setAttendance(id, entries, { base_gen: pubGen });
        attDone = true;
      }
      if (metaChanged) await upsertGameMeta({ ...meta, league: meta.league ?? "" }, { base_gen: attDone ? await publicGen(id) : pubGen });
    } catch (e) {
      if (!attDone) for (const pid of created) await deletePlayer(pid);
      if (e instanceof GenConflictError) q = "?conflict=1"; // 黙殺せず可視化
      else if (e instanceof Error) q = `?perr=${encodeURIComponent(e.message)}`; // 参照ガード(欠席にできない)等
      else throw e;
    }
    revalidatePath(`/admin/games/${id}`);
    redirect(`/admin/games/${id}${q}`);
  }

  /** 参加者一覧の行操作(§9.6/§12): 削除。public 直コミット＋楽観ロック。(助っ人の追加は出欠の保存に含める) */
  async function participantAction(formData: FormData) {
    "use server";
    const act = String(formData.get("act") ?? "");
    const pid = String(formData.get("pid") ?? "");
    let q = "";
    try {
      if (act === "remove") await removeParticipant(id, pid, { base_gen: pubGen });
    } catch (e) {
      if (e instanceof GenConflictError) q = `?perr=${encodeURIComponent(draftRaceMsg("参加者を変更"))}`;
      else if (e instanceof Error) q = `?perr=${encodeURIComponent(e.message)}`;
      else throw e;
    }
    revalidatePath(`/admin/games/${id}`);
    redirect(`/admin/games/${id}${q}`);
  }

  return (
    <div>
      {conflict && (
        <p className="loss">{draftRaceMsg("試合情報・出欠を保存")}</p>
      )}
      {perr && <p className="loss">{perr}</p>}
      {unclear > 0 && (
        <p className="flagbar"><b>要確認 {unclear}件</b>あります。<Link href={`/games/${id}/text?preview=1`}>テキストスコア（プレビュー）</Link>で確認し、「承認」するか、<Link href={`/admin/games/${id}/note`}>ノート入力</Link>で直して再集計してください。</p>
      )}
      {hasDraft && <DraftBlockNotice gameId={id} op="メタ・出欠を手修正" />}

      <GameSetupForm
        key={pubGen} // 保存に成功して公開版が進んだら作り直す(画面の状態を保存後の内容から始める)
        action={saveAll}
        players={players}
        presentIds={presentRoster}
        disabled={hasDraft}
        meta={<>
          <label>日付<input type="date" name="date" defaultValue={g.date} required /></label>
          <label>対戦相手<input name="opponent" defaultValue={g.opponent} required /></label>
          <label>区分（リーグ）<input name="league" defaultValue={g.league ?? ""} placeholder="東葛Bリーグ 等" /></label>
          <label>先後<select name="home_away" defaultValue={g.home_away ?? ""}>
            <option value="away">先攻</option><option value="home">後攻</option><option value="">未定</option>
          </select></label>
          <ResultOverride
            defaultOverride={r != null}
            our={r ? r.our_score : ""}
            their={r ? r.their_score : ""}
            outcome={r?.outcome ?? "win"}
            decidedBy={r?.decided_by ?? "regulation"}
            disabled={hasDraft}
          />
        </>}
      />

      <h2>参加者一覧</h2>
      <p className="muted">この試合の人リスト（成績はここの参加者に紐づく）。削除は成績の参照が無い場合のみ可能です。シーズン集計から外すには選手の種別を助っ人にします（選手マスタ側で管理）。</p>
      {parts.length === 0 ? (
        <p className="muted">参加者がいません（出欠の保存で作成されます）。</p>
      ) : (
        <table>
          <thead><tr><th className="tl">名前</th><th>種別</th><th>出欠</th><th className="tl">操作</th></tr></thead>
          <tbody>
            {parts.map((p) => {
              const kind = p.link.kind === "roster" ? "自軍" : p.link.was ? "集計外（元自軍）" : "助っ人";
              return (
                <tr key={p.id}>
                  <td className="tl">{nameOf(p.id)}</td>
                  <td className="muted">{kind}</td>
                  <td>出席</td>
                  <td className="tl">
                    <GuardedActionForm action={participantAction} style={{ display: "inline-flex", gap: "0.4rem" }}>
                      <input type="hidden" name="pid" value={p.id} />
                      <button className="db-act" name="act" value="remove" disabled={hasDraft} title="成績の参照が無い場合のみ削除できます">削除</button>
                    </GuardedActionForm>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <h2>危険な操作</h2>
      <p className="muted">試合の完全削除。版履歴・未確定の集計結果・入力ノートもすべて消え、元に戻せません。</p>
      <DeleteGameButton gameId={id} date={g.date} opponent={g.opponent} />
    </div>
  );
}
