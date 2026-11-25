"use client";
// フリック入力の入力画面。上から 状況 / 守備図 / 下の欄(直前の記録、または候補)。
// 守備図以外は高さを固定し、何が起きても押す場所が動かないようにする。
// 記録の一覧と「交代」は、この画面の上に重ねて開く(たまに要るものは、普段は小さな入口だけを置く)。
import { useEffect, useMemo, useState } from "react";
import { StatusBar } from "@/components/flick/StatusBar";
import { PlayLog } from "@/components/flick/PlayLog";
import { ScoreInput } from "@/components/flick/ScoreInput";
import { PlayPanel, type Focus } from "@/components/flick/PlayPanel";
import { LineupSheet } from "@/components/flick/LineupSheet";
import { useScorebookCtx } from "@/components/flick/ScorebookContext";
import { recordRows, type Sel } from "@/lib/flick/records";
import { shortName } from "@/lib/flick/words";

export default function FlickInputPage() {
  const { state, doc, nameOf, pending, open } = useScorebookCtx();
  const [lineup, setLineup] = useState(false);
  const [focus, setFocus] = useState<Focus>(null); // 候補のうち、いま直している1つ
  const [log, setLog] = useState<{ sel: Sel | null } | null>(null); // 記録の一覧(sel=開いたときに詳細を出す記録)
  const rows = useMemo(() => recordRows(doc, state.during, nameOf, shortName), [doc, state.during, nameOf]);
  const hasPending = !!pending;
  useEffect(() => { if (!hasPending) setFocus(null); }, [hasPending]);
  return (
    <>
      <StatusBar onLineup={() => setLineup(true)} />
      <ScoreInput focus={focus} setFocus={setFocus} />
      <PlayPanel focus={focus} setFocus={setFocus} last={rows.at(-1) ?? null} onLog={() => setLog({ sel: null })} onDetail={(sel) => setLog({ sel })} />
      {log && <PlayLog rows={rows} initial={log.sel} onClose={() => setLog(null)} onEdit={(sel) => { setLog(null); open(sel); }} />}
      {lineup && <LineupSheet onClose={() => setLineup(false)} />}
    </>
  );
}
