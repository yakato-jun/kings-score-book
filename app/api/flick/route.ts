/**
 * フリック入力の構造化情報の読み込みと自動保存(ノートの自動保存 /api/notes と同じ役割)。AIは呼ばない。
 * 読み込みを API にしているのは、画面を開くたびに必ず最新を取るため。画面の枠(layout)に載せて渡すと、
 * ブラウザ側で枠ごと使い回され、タブを移って戻ったときに古い内容で画面が作られる(入力が消えて見える)。
 */
import { NextResponse } from "next/server";
import { loadGame } from "@/lib/db/games";
import { isHiddenGame } from "@/lib/db/hidden";
import { loadFlick, saveFlickInput } from "@/lib/db/notes";
import { loadPlayerList } from "@/lib/db/players";
import { hasHiddenAccess } from "@/lib/hidden-gate";
import type { FlickInput } from "@/lib/flick/input";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" };

/** 下敷きの試合(公開版)・保存済みの構造化情報とその版・選手マスタ */
export async function GET(req: Request) {
  try {
    const gameId = new URL(req.url).searchParams.get("gameId") ?? "";
    if (!gameId) return NextResponse.json({ error: "対象試合が指定されていません" }, { status: 400, headers: NO_STORE });
    // 非公開の試合は、仮パスワードを通過した端末にだけ中身を返す
    if ((await isHiddenGame(gameId)) && !(await hasHiddenAccess())) return NextResponse.json({ error: "この試合は非公開です" }, { status: 403, headers: NO_STORE });
    const [base, flick, players] = await Promise.all([loadGame(gameId), loadFlick(gameId), loadPlayerList()]);
    if (!base) return NextResponse.json({ error: "試合が見つかりません" }, { status: 404, headers: NO_STORE });
    const masters = players.map((p) => ({ id: p.id, name: p.name, type: p.type }));
    return NextResponse.json({ base, input: flick.input, rev: flick.rev, masters }, { headers: NO_STORE });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500, headers: NO_STORE });
  }
}

/**
 * 保存。rev=この内容の元になった版。保存先の版と違えば 409 を返して保存しない
 * (古い画面の内容で、新しい内容を上書きしない)。rev を送らない古い画面からの保存も受け付けない。
 */
export async function POST(req: Request) {
  try {
    const { gameId, input, rev } = (await req.json()) as { gameId?: string; input?: FlickInput; rev?: number };
    if (!gameId) return NextResponse.json({ error: "対象試合が指定されていません" }, { status: 400 });
    if (!input || !Array.isArray(input.pas) || !Array.isArray(input.lineups)) return NextResponse.json({ error: "入力の形式が不正です" }, { status: 400 });
    if (typeof rev !== "number") return NextResponse.json({ error: "画面が古くなっています。読み込み直してください" }, { status: 409 });
    const next = await saveFlickInput(gameId, input, rev, new Date().toISOString());
    if (next === null) return NextResponse.json({ error: "ほかの画面で内容が更新されています" }, { status: 409 });
    return NextResponse.json({ ok: true, rev: next });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
