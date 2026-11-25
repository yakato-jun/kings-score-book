/** 非公開の試合の中身(と、それを含めたシーズン成績)を見るための仮パスワード入力(暫定)。照合は /api/hidden-auth(cookie)。 */
export const dynamic = "force-dynamic";

export default async function HiddenGatePage({ searchParams }: { searchParams: Promise<{ e?: string; next?: string }> }) {
  const sp = await searchParams;
  return (
    <div style={{ maxWidth: "22rem", margin: "3rem auto" }}>
      <h1>非公開の試合</h1>
      <p className="muted">非公開の試合の記録を見るには、パスワードが必要です。</p>
      {sp.e && <p className="loss">パスワードが違います。</p>}
      <form method="post" action="/api/hidden-auth" className="adminform">
        <input type="hidden" name="next" value={sp.next ?? "/admin/games"} />
        <label>
          パスワード
          <input type="password" name="password" autoFocus required autoComplete="off" />
        </label>
        <div>
          <button>開く</button>
        </div>
      </form>
    </div>
  );
}
