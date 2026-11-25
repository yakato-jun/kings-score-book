/** フリック入力の構造化情報の自動保存(ノートの自動保存 /api/notes と同じ役割)。AIは呼ばない。 */
import { NextResponse } from "next/server";
import { saveFlickInput } from "@/lib/db/notes";
import type { FlickInput } from "@/lib/flick/input";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { gameId, input } = (await req.json()) as { gameId?: string; input?: FlickInput };
    if (!gameId) return NextResponse.json({ error: "対象試合が指定されていません" }, { status: 400 });
    if (!input || !Array.isArray(input.pas) || !Array.isArray(input.lineups)) return NextResponse.json({ error: "入力の形式が不正です" }, { status: 400 });
    await saveFlickInput(gameId, input, new Date().toISOString());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
