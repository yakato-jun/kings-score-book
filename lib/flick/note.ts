// 構造化情報をノートにする。ノートは AI 集計の入力で、自由文のノートと同じ流れに乗る。
// AI は「人が書いた試合メモを記録に起こす」役なので、渡すのは今まで人が書いてきたノートと同じ書き方の文章にする
// (構造化データのまま渡すと、AI は文章の部分しか記録に起こさない)。
// 書き方: オーダー → 回の見出し → 1打席1行(打順・打者・打席中の出来事・プレー・走者の動き・得点・打席後のアウト数と走者)。
// 出すのは下敷き(公開版)に対して直した分・足した分だけ＝公開後は「変更点だけのノート」になる。
import type { BaserunDuring, BaserunMove, GameDoc, Participant, PlateAppearance, Runners } from "../types/v2";
import { outsMade } from "../agg";
import { derivePAStates, foldRunners } from "../ops/gamestate";
import { flickGameDoc, ownHalfOf } from "./game";
import { coreOfBase, paKey, type Core } from "./input";
import type { LineupVersion, OrderEntry } from "./lineup";

const POS_NAME: Record<string, string> = {
  "1": "ピッチャー", "2": "キャッチャー", "3": "ファースト", "4": "セカンド", "5": "サード", "6": "ショート",
  "7": "レフト", "8": "センター", "9": "ライト", DH: "DH",
};
const BASE_NAME: Record<string, string> = { "1": "一塁", "2": "二塁", "3": "三塁" };
const posName = (p: string | null | undefined) => (p == null ? "" : POS_NAME[p] ?? p);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const halfName = (h: string) => (h === "top" ? "表" : "裏");

/** 打者が結果どおりに着く塁(わざわざ書かない) */
const STD_BASE: Record<string, string> = { H1: "1", H2: "2", H3: "3", HR: "home", BB: "1", HBP: "1", E: "1", FC: "1", CI: "1" };

/** 走者1人の動き。from が無い移動は打者自身(既存の記録と同じ表し方) */
function moveText(m: BaserunMove, result: string | null): string | null {
  const reason = m.reason ? `（${m.reason}）` : "";
  if (m.from == null) {
    if (m.to === STD_BASE[result ?? ""]) return null;
    if (m.to === "out") return `打者走者はアウト${reason}`;
    if (m.to === "home") return `打者も生還${reason}`;
    return `打者は${BASE_NAME[m.to] ?? m.to}へ${reason}`;
  }
  if (!BASE_NAME[m.from]) return null; // 塁が読めない移動は書かない
  const who = `${BASE_NAME[m.from]}ランナーが`;
  if (m.to === "home") return `${who}生還${reason}`;
  if (m.to === "out") return `${who}アウト${reason}`;
  return `${who}${BASE_NAME[m.to] ?? m.to}へ${reason}`;
}

/** 前の走者(三塁)から、打者は最後の順に並べる */
const leadFirst = (ms: BaserunMove[]) => [...ms].sort((a, b) => Number(b.from ?? 0) - Number(a.from ?? 0));

const DURING_LEAD: Record<string, string> = { WP: "暴投", PB: "捕逸（パスボール）", BK: "ボーク", OTHER: "その他" };

/** 打席中の出来事 */
function duringText(ev: BaserunDuring): string {
  const moves = leadFirst(ev.runners ?? []);
  const note = ev.note ? `（${ev.note}）` : "";
  const from = (m: BaserunMove) => `${BASE_NAME[m.from ?? ""] ?? ""}ランナー`;
  // 盗塁・盗塁死・牽制は、走者ごとに実際の行き先で書く(盗塁を試みたがアウト、牽制の悪送球で進塁、なども同じ出来事の中で起きる)
  const dest = (m: BaserunMove) => (m.to === "home" ? "生還" : `${BASE_NAME[m.to] ?? m.to}へ`);
  if (ev.event === "SB" || ev.event === "CS") return `打席中に${moves.map((m) => (m.to === "out" ? `${from(m)}が盗塁失敗でアウト` : `${from(m)}が盗塁、${dest(m)}`)).join("、")}${note}`;
  if (ev.event === "PO") return `打席中に${moves.map((m) => (m.to === "out" ? `${from(m)}が牽制でアウト` : `牽制の悪送球で${from(m)}が${dest(m)}`)).join("、")}${note}`;
  const moved = moves.map((m) => moveText(m, null)).filter(Boolean).join("、");
  return `打席中に${DURING_LEAD[ev.event] ?? ev.event}${moved ? `、${moved}` : ""}${note}`;
}

/** 打席のプレー(結果と打球) */
function playText(pa: PlateAppearance): string {
  const f = pa.fielding;
  const pos = posName(f?.hit_to);
  const seq = f?.sequence ?? [];
  // 送球順。1人で処理したゴロは、送球が無いことを書く(書かないと「送球の有無が不明」と受け取られる)
  const thrown = seq.length >= 2 ? `（${seq.join("-")}）` : seq.length === 1 ? "（送球なし、自分でアウトにした）" : "";
  // 「その他」の打席: 種類は決めつけず、打者が塁に出たかアウトかだけを書く(何が起きたかは、補足＝入力者の特記で伝える)
  if (pa.note === "その他") return pa.result === "OUT" ? "その他、アウト" : "その他、出塁";
  switch (pa.result) {
    case "K":
      if (!pa.dropped_third_strike) return "三振";
      // 振り逃げで一塁アウトになった場合は、送球でアウトにしたことを書く
      return f?.outs?.length ? `三振（振り逃げを試みたが、${seq.length >= 2 ? `${seq.join("-")}の送球で` : ""}一塁でアウト）` : "三振（振り逃げ）";
    case "BB": return pa.intentional ? "申告敬遠" : "フォアボール";
    case "HBP": return "デッドボール";
    case "SH": return `${pos}送りバント（犠打）${thrown}`;
    case "SF": return `${pos}犠牲フライ`;
    case "OUT":
      if (!f?.hit_to) return "アウト";
      if (f.hit_type === "G") return `${pos}ゴロ${thrown}`;
      if (f.hit_type === "L") return `${pos}ライナー`;
      return pa.note === "ファウルフライ" ? `${pos}ファールフライ` : `${pos}フライ`;
    case "H": case "H1": return f?.hit_to && Number(f.hit_to) <= 6 ? `${pos}内野安打` : `${pos}ヒット`;
    case "H2": return `${pos}2ベースヒット`;
    case "H3": return `${pos}3ベースヒット`;
    case "HR": return `${pos}ホームラン`;
    case "E": {
      const es = f?.errors ?? [];
      // 打球を処理した野手1人の失策: 「ショート送球エラー」「ショート捕球エラー」の形。種類は記録のとおりに書く(未選択なら種類は書かない)
      if (es.length <= 1 && (!es[0] || String(es[0].pos) === String(f?.hit_to))) {
        return `${pos}${errorKind(es[0]?.type)}エラー${seq.length >= 2 ? `（${seq.join("-")}）` : ""}`;
      }
      // 別の野手の失策: 打球と送球を書いたうえで、誰のどんな失策で出塁したかを書く(例: ピッチャーゴロ（1-2-5）、キャッチャーの送球エラーで出塁)
      return `${pos}${f?.hit_type === "G" || !f?.hit_type ? "ゴロ" : "フライ"}${seq.length >= 2 ? `（${seq.join("-")}）` : ""}、${es.map(errorText).join("、")}で出塁`;
    }
    case "FC": return `${pos}ゴロ、野選（フィルダースチョイス）${thrown}`;
    case "CI": return "打撃妨害";
    case "INC": return "走者アウトにより打席未完了";
    default: return String(pa.result ?? "不明");
  }
}

/** 失策の種類の言葉。記録のとおり(入力者が選んだもの・過去の記録に入っているもの)。未選択は空 */
function errorKind(type: string | null | undefined): string {
  const t = type ?? "";
  return t === "throwing" ? "送球" : t === "fielding" ? "捕球" : t === "drop" ? "落球" : t === "fumble" ? "ファンブル" : t.replace(/エラー$/, "");
}

/** 失策1件(誰の・どんな) */
function errorText(e: { pos: string; type?: string | null }): string {
  const kind = errorKind(e.type);
  return `${posName(e.pos)}${kind ? `の${kind}` : "の"}エラー`;
}

/** 打席後のアウト数と走者 */
function stateText(outs: number, r: Runners): string {
  if (outs >= 3) return "3アウトチェンジ";
  const on = [r.first && "一", r.second && "二", r.third && "三"].filter(Boolean).join("");
  return `${outs === 0 ? "ノーアウト" : `${outs}アウト`} ${on === "一二三" ? "ランナー満塁" : on ? `ランナー${on}塁` : "ランナーなし"}`;
}

function memoOf(pa: PlateAppearance): string {
  return (pa.annotations ?? []).filter((a) => a.type === "other" && a.source === "manual").map((a) => a.detail).join(" ");
}

type NameOf = (id: string) => string;

/**
 * 人の呼び方。マスタにいない助っ人には（助っ人）を添える(過去のノートと同じ)。
 * 選手マスタに同じ姓(名前の先頭の語)の選手がほかにいる人には、マスタIDを添える(名前だけでは誰か決まらないため)。
 */
function namer(participants: Participant[], nameOf: NameOf, masters: { id: string; name: string }[]): NameOf {
  const guest = new Set(participants.filter((p) => p.link.kind === "guest").map((p) => p.id));
  const family = (name: string) => name.trim().split(/[\s　]+/)[0];
  const count = new Map<string, number>();
  for (const m of masters) count.set(family(m.name), (count.get(family(m.name)) ?? 0) + 1);
  const masterOf = new Map(participants.map((p) => [p.id, p.link.kind === "roster" ? p.link.player_id : null]));
  const familyOf = new Map(masters.map((m) => [m.id, family(m.name)]));
  return (id) => {
    const mid = masterOf.get(id);
    const ambiguous = !!mid && (count.get(familyOf.get(mid) ?? "") ?? 0) > 1;
    return `${nameOf(id)}${ambiguous ? `（${mid}）` : ""}${guest.has(id) ? "（助っ人）" : ""}`;
  };
}

/** 打席1行の本文(打順・打者 … 打席後の状態) */
function paLine(pa: PlateAppearance, own: boolean, before: { outs: number; runners: Runners }, name: NameOf): string {
  const who = own ? `${pa.batting_slot ?? "?"}番 ${name(pa.batter_id)}` : `${pa.opponent_slot ?? pa.batter_id.replace(/^o/, "")}番`;
  const runs = (pa.runs ?? []).length;
  // 四死球の押し出し(1つ先の塁へ)は書かない: サーバーが四死球から自動で進める(書くと二重に進む)。打席後の走者の状態で伝わる
  const walk = pa.result === "BB" || pa.result === "HBP";
  const forced = (m: BaserunMove) => walk && m.from != null && (m.to === String(Number(m.from) + 1) || (m.from === "3" && m.to === "home"));
  const parts = [
    ...(pa.baserunning_during ?? []).map(duringText),
    playText(pa),
    // 失策出塁以外の打席(凡打・安打など)であった失策も書く
    ...(pa.result !== "E" ? (pa.fielding?.errors ?? []).map(errorText) : []),
    ...leadFirst(pa.baserunning_after ?? []).filter((m) => !forced(m)).map((m) => moveText(m, pa.result)).filter((t): t is string => !!t),
    ...(runs ? [`${runs}点`] : []),
  ];
  const memo = memoOf(pa);
  const after = stateText(before.outs + outsMade(pa), foldRunners(before.runners, pa));
  const unsure = (pa.annotations ?? []).some((a) => a.type === "unclear" && a.source === "manual");
  return `${who} ${parts.join("。")}。${after}${memo ? `。補足：${memo}` : ""}${unsure ? "。補足：入力者がこの打席に「あとで確認」の印を付けている（内容が不確か）" : ""}`;
}

function startLines(entries: OrderEntry[], name: NameOf): string[] {
  return entries.map((e) => `${e.order != null ? `${e.order}番` : "打順なし"} ${posName(e.position_id) || "守備なし"} ${name(e.player_id)}`);
}

/**
 * オーダーの版の違いを行にする。1行に書くのは1つのことだけ(守備位置の変更 / 打順の変更)。
 * 1行に両方を書くと、片方しか記録に起こされないことがあった(退いた人の守備位置が外れず、同じ位置に2人になる)。
 * 守備位置は「前→後」で書き、いない側は「ベンチ」(過去のノートの「（選手） 1→ベンチ」「（選手） ベンチ→1」と同じ書き方)。
 * 先に守備位置の行、あとに打順の行を並べる。
 */
function changeLines(prev: OrderEntry[], next: OrderEntry[], name: NameOf): string[] {
  const pm = new Map(prev.map((e) => [e.player_id, e]));
  const nm = new Map(next.map((e) => [e.player_id, e]));
  const at = (e: OrderEntry | undefined) => (e ? posName(e.position_id) || "守備なし" : "ベンチ");
  const ids = [...prev.map((e) => e.player_id), ...next.filter((e) => !pm.has(e.player_id)).map((e) => e.player_id)];
  const fielding: string[] = [];
  const batting: string[] = [];
  for (const id of ids) {
    const p = pm.get(id), e = nm.get(id);
    // 守備位置を持たずに入る人(代打)は、守備の行を書かない(打順の行だけ)
    if (at(p) !== at(e) && !(!p && at(e) === "守備なし")) fielding.push(`${name(id)} ${at(p)}→${at(e)}`);
    const po = p?.order ?? null, eo = e?.order ?? null;
    if (po !== eo) batting.push(`${name(id)} ${po == null ? `打順${eo}番に入る` : eo == null ? `打順${po}番から外れる` : `打順 ${po}番→${eo}番`}`);
  }
  return [...fielding, ...batting];
}

/** ノート。nameOf=参加者IDから名前 / masters=選手マスタ(同じ姓の見分けに使う)。変更点が無ければ空文字 */
export function flickNote(base: GameDoc, core: Core, nameOf: NameOf, masters: { id: string; name: string }[] = []): string {
  const b = coreOfBase(base);
  const doc = flickGameDoc(base, core);
  const states = derivePAStates(doc);
  const name = namer(core.participants, nameOf, masters);
  const own = ownHalfOf(core.homeAway);
  const lines: string[] = [];
  const gap = () => { if (lines.length && lines[lines.length - 1] !== "") lines.push(""); };

  if (core.homeAway && core.homeAway !== b.homeAway) lines.push(`N-KINGS は${core.homeAway === "away" ? "先攻" : "後攻"}`);

  const isNew = (v: LineupVersion) => !b.lineups.some((x) => same(x, v));
  const start = core.lineups[0];
  if (start && isNew(start)) { gap(); lines.push("N-KINGS スタメン", ...startLines(start.entries, name)); }
  // 試合中の版(2版目以降)のうち新しいもの。有効になる打席の直前に書く
  const pending = core.lineups.map((v, i) => ({ v, i })).filter(({ v, i }) => i > 0 && isNew(v));
  const changeBlock = ({ v, i }: { v: LineupVersion; i: number }, where: string) => {
    const cs = changeLines(core.lineups[i - 1].entries, v.entries, name);
    return cs.length ? [`N-KINGS 選手・守備の変更（${where}）`, ...cs] : [];
  };

  const basePA = new Map(b.pas.map((p) => [paKey(p), p]));
  let heading = "";
  const head = (pa: { inning: number; half: string }) => {
    const h = `${pa.inning}回${halfName(pa.half)}`;
    if (h !== heading) { gap(); lines.push(h); heading = h; }
  };
  doc.plate_appearances.forEach((pa, idx) => {
    const src = core.pas[idx]; // 構造化情報の側の打席(下敷きとの比較はこちらで行う)
    for (let k = 0; k < pending.length;) {
      const ef = pending[k].v.effective_from;
      if (ef.inning === pa.inning && ef.half === pa.half && (ef.before_order ?? 1) === pa.order) {
        const blk = changeBlock(pending.splice(k, 1)[0], "次の打席の前から");
        if (blk.length) { head(pa); lines.push(...blk); }
      } else k++;
    }
    const was = basePA.get(paKey(src));
    if (was && same(was, src)) return; // 下敷きのまま
    const st = states.get(pa) ?? { outs: 0, runners: { first: null, second: null, third: null } };
    const body = paLine(pa, pa.half === own, st, name);
    head(pa);
    lines.push(was ? `${pa.inning}回${halfName(pa.half)} ${pa.order}番目の打席を次の内容に修正：${body}` : body);
  });
  // まだ打席が無い時点からの変更(次の打席の前)
  for (const p of pending) {
    const ef = p.v.effective_from;
    const blk = changeBlock(p, `${ef.inning}回${halfName(ef.half)} ${ef.before_order ?? 1}番目の打席の前から`);
    if (blk.length) { gap(); lines.push(...blk); }
  }
  return lines.join("\n");
}
