// テキスト速報(試合前情報＋半イニングごとの経過)。GameDoc から描く表示部品。
// 状況(アウト数と塁)は打者の行に付けず、プレーとプレーの間に独立した行で出す(その時点の状況が1回ずつ並ぶ)。
// DB は読まない。打席ごとの操作(修正リンク・要確認の解決など)は呼び出し側が差し込む。
import { Fragment, type ReactNode } from "react";
import { halfInnings, situationLabel, playLine, batterLabel, paAnchor, paSteps, annotationLines, lineupChangeLine, type Situation } from "@/lib/textlog";
import { POS_ABBR } from "@/lib/lineup";
import { BaseDiamond } from "@/components/BaseDiamond";
import { derivePAStates } from "@/lib/ops/gamestate";
import type { GameDoc, PlateAppearance } from "@/lib/types/v2";

/** 状況の行(塁の絵を行頭の目印に、アウト数と塁の言葉。score があれば、その時点の得点「先攻 - 後攻」を札で添える)。sub は打席中の出来事のあと(字下げ) */
function StateRow({ sit, score, sub }: { sit: Situation; score: string | null; sub?: boolean }) {
  const label = situationLabel(sit.outs, sit.runners);
  return (
    <div className={sub ? "pbp-state sub" : "pbp-state"}>
      <BaseDiamond first={!!sit.runners.first} second={!!sit.runners.second} third={!!sit.runners.third} outs={sit.outs} label={label} />
      <span className="pbp-state-label">{label}</span>
      {score && <span className="pbp-score">{score}</span>}
    </div>
  );
}

export function PlayByPlay({ doc, nameOf, paTools, unclearTools }: {
  doc: GameDoc;
  nameOf: (id: string) => string;
  /** 打席の見出し行の右に出す操作 */
  paTools?: (pa: PlateAppearance, order: number) => ReactNode;
  /** 要確認(unclear)の注記に添える操作 */
  unclearTools?: (pa: PlateAppearance, order: number, rule: string | null) => ReactNode;
}) {
  const g = doc.game;
  const away = g.home_away === "away";
  const firstName = away ? "キングス" : g.opponent; // 先攻(表)
  const secondName = away ? g.opponent : "キングス"; // 後攻(裏)

  // 先発ラインアップ(seq 0)
  const start = [...(doc.lineup_snapshots ?? [])].sort((a, b) => a.seq - b.seq)[0];
  const kingsStart = [...(start?.lineup ?? [])]
    .filter((e) => e.player_id)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  // 相手は身元非追跡(§9)＝スタメン表は出さない(打順位置は各打席の opponent_slot が持つ)

  const halves = halfInnings(doc);
  const states = derivePAStates(doc); // 開始時アウト/走者/order を結果から導出(保存値を使わない)

  // 得点の実況行: 得点が入った打席に「生還者」と「その時点のスコア」を添える(中継のように流れが読める)。
  // 累計は半イニング列を時系列に畳むだけ=保存値不要(導出はサーバの仕事)。得点者不明(null)は正直にそう出す。
  let topRuns = 0;
  let botRuns = 0;
  const runLines = new Map<(typeof halves)[number]["pas"][number], string>();
  const scoreBefore = new Map<(typeof halves)[number]["pas"][number], { top: number; bot: number }>(); // 各打席の前の得点(状況の行に出す)
  for (const hh of halves) {
    for (const pa of hh.pas) {
      scoreBefore.set(pa, { top: topRuns, bot: botRuns });
      const n = pa.runs?.length ?? 0;
      if (n === 0) continue;
      if (hh.half === "top") topRuns += n; else botRuns += n;
      const names = (pa.runs ?? []).map((r) => (r.runner_id ? nameOf(r.runner_id) : "得点者不明")).join("・");
      runLines.set(pa, `得点: ${names}が生還（${firstName} ${topRuns} - ${botRuns} ${secondName}）`);
    }
  }

  // 選手交代・守備変更の表示行: スナップショット差分を effective_from(回/表裏/どの打席の前か)の位置へ差し込む
  const snaps = [...(doc.lineup_snapshots ?? [])].sort((a, b) => a.seq - b.seq);
  const changeEvents = new Map<string, { before: number; line: string }[]>();
  for (let i = 1; i < snaps.length; i++) {
    const line = lineupChangeLine(snaps[i - 1], snaps[i], nameOf);
    if (!line) continue;
    const ef = snaps[i].effective_from;
    const k = `${ef.inning}-${ef.half}`;
    const arr = changeEvents.get(k) ?? [];
    arr.push({ before: ef.before_order ?? 0, line });
    changeEvents.set(k, arr);
  }

  return (
    <>
      <h2>試合前情報</h2>
      <div className="pregame">
        <div>
          <p className="muted" style={{ margin: "0 0 0.25rem" }}>キングス スタメン</p>
          <table>
            <tbody>
              {kingsStart.map((e) => (
                <tr key={e.player_id}>
                  <td>{e.order ?? "－"}</td>
                  <td>{e.position_id ? POS_ABBR[e.position_id] ?? e.position_id : ""}</td>
                  <td className="tl">{nameOf(e.player_id)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <p className="muted" style={{ margin: "0 0 0.25rem" }}>{g.opponent} スタメン</p>
          <p className="muted">個別の打順記録なし</p>
        </div>
      </div>

      {halves.map((h) => {
        const offense = h.half === "top" ? firstName : secondName;
        // この半イニングの交代/守備変更を「どの打席の前か(before_order)」で打席列に差し込む
        const evs = [...(changeEvents.get(`${h.inning}-${h.half}`) ?? [])].sort((a, b) => a.before - b.before);
        let evIdx = 0;
        // 得点の札は、回の最初の行と、得点が変わった直後の行にだけ出す(変わらない数字を毎行くり返さない)
        let shownScore: string | null = null;
        const scoreIfChanged = (sc: string) => (sc === shownScore ? null : (shownScore = sc));
        const rows: ({ kind: "pa"; pa: (typeof h.pas)[number] } | { kind: "chg"; line: string })[] = [];
        for (const pa of h.pas) {
          const ord = states.get(pa)?.order ?? pa.order;
          while (evIdx < evs.length && evs[evIdx].before <= ord) rows.push({ kind: "chg", line: evs[evIdx++].line });
          rows.push({ kind: "pa", pa });
        }
        while (evIdx < evs.length) rows.push({ kind: "chg", line: evs[evIdx++].line }); // 半イニング末尾扱いの変更
        return (
          <section className="pbp-half" key={`${h.inning}-${h.half}`}>
            <h2 className="ih">
              {h.inning}回{h.half === "top" ? "表" : "裏"}　{offense}の攻撃
            </h2>
            {rows.map((row, ri) => {
              if (row.kind === "chg") return (
                <div className="pbp-change" key={`chg-${ri}`}>⇄ {row.line}</div>
              );
              const pa = row.pa;
              const st = states.get(pa) ?? { outs: pa.outs ?? 0, runners: { first: null, second: null, third: null }, order: pa.order }; // 走者は導出が正本(保存走者スナップは§9で廃止)
              const steps = paSteps(st, pa, nameOf);
              const isLast = pa === h.pas[h.pas.length - 1];
              // その時点の得点。攻撃側に、この打席でそこまでに入った点を足す(打席中の出来事は生還の数、打席のあとは得点の件数)
              const sb = scoreBefore.get(pa) ?? { top: 0, bot: 0 };
              const scoreAt = (add: number) => (h.half === "top" ? `${sb.top + add} - ${sb.bot}` : `${sb.top} - ${sb.bot + add}`);
              let duringHome = 0;
              const duringScores = (pa.baserunning_during ?? []).map((ev) => scoreAt((duringHome += (ev.runners ?? []).filter((m) => m.to === "home").length)));
              return (
                <Fragment key={st.order}>
                  {/* この打席の前の状況 */}
                  <StateRow sit={st} score={scoreIfChanged(scoreAt(0))} />
                  <div className="pbp-pa" id={paAnchor(pa.inning, pa.half, st.order)}>
                    <div>
                      <span className="pbp-num">{st.order}：</span>
                      <span className="pbp-batter">{batterLabel(pa, nameOf)}</span>
                      {paTools?.(pa, st.order)}
                    </div>
                    {/* 打席中の出来事は字下げし、そのあとの状況を続ける */}
                    {steps.during.map((d, k) => (
                      <Fragment key={k}>
                        <div className="pbp-during">{d.line}</div>
                        {d.after.outs < 3 && <StateRow sit={d.after} score={scoreIfChanged(duringScores[k])} sub />}
                      </Fragment>
                    ))}
                    <div className="pbp-play">{playLine(pa, st.outs)}</div>
                    {runLines.has(pa) && <div className="pbp-runs">⚾ {runLines.get(pa)}</div>}
                    {annotationLines(pa).map((a, k) => (
                      <div className={`pbp-anno ${a.kind}`} key={k}>
                        ※ {a.text}
                        {a.kind === "unclear" && unclearTools?.(pa, st.order, a.rule)}
                      </div>
                    ))}
                  </div>
                  {/* 最後の打席のあとの状況(次の打席がまだ無い)。3アウトなら出さない */}
                  {isLast && steps.after.outs < 3 && <StateRow sit={steps.after} score={scoreIfChanged(scoreAt(pa.runs?.length ?? 0))} />}
                </Fragment>
              );
            })}
            <p className="pbp-sum">
              得点 {h.runs}　安打 {h.hits}　四死球 {h.walks}
            </p>
          </section>
        );
      })}
    </>
  );
}
