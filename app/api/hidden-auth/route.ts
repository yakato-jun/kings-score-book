/** 非公開の試合の仮パスワード照合(暫定)。合えば cookie を設定して元の画面へ戻す。作りはログイン(/api/auth)と同じ。 */
import { NextResponse } from "next/server";
import { HIDDEN_COOKIE, HIDDEN_COOKIE_MAX_AGE, HIDDEN_PASSWORD, hiddenToken } from "@/lib/hidden-gate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const form = await req.formData();
  const pw = String(form.get("password") ?? "");
  const rawNext = String(form.get("next") ?? "/admin/games");
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/admin/games"; // open redirect防止(同一サイトのパスのみ)
  const origin = `${req.headers.get("x-forwarded-proto") ?? "http"}://${req.headers.get("host") ?? new URL(req.url).host}`;
  if (pw !== HIDDEN_PASSWORD) {
    const back = new URL("/hidden", origin);
    back.searchParams.set("e", "1");
    back.searchParams.set("next", next);
    return NextResponse.redirect(back, 303);
  }
  const res = NextResponse.redirect(new URL(next, origin), 303);
  res.cookies.set(HIDDEN_COOKIE, await hiddenToken(), {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: HIDDEN_COOKIE_MAX_AGE,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
