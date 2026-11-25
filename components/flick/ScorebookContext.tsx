"use client";
// フリック入力の各画面(入力・オーダー・ボックス・テキスト・AI集計)で共有する状態。layout が持ち、各画面は useScorebookCtx で読む。
// base=下敷きの試合(公開版。未公開ならメタだけの空の試合)。その上に構造化情報(直した分・足した分)を重ねた全体を扱う。
// doc は全体に既存の検査(applyValidation)をかけたもの＝食い違いは要確認として打席に付く。
// save を渡すと、構造化情報が変わるたびに自動で保存する(ノートの自動保存と同じ役割)。
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flickGameDoc } from "@/lib/flick/game";
import { applyInput, inputOf, type Core, type FlickInput } from "@/lib/flick/input";
import { docNameResolver } from "@/lib/names";
import { applyValidation } from "@/lib/ops/validate";
import type { GameDoc } from "@/lib/types/v2";
import type { MasterPlayer } from "@/lib/flick/lineup";
import { useScorebook } from "./useScorebook";

export type SaveState = "idle" | "saving" | "saved" | "error";
type Ctx = ReturnType<typeof useScorebook> & {
  doc: GameDoc; nameOf: (id: string) => string; masters: MasterPlayer[];
  href: string; // タブの起点のURL
  base: GameDoc;
  input: FlickInput; // いまの構造化情報(下敷きに対して直した分・足した分)
  saveState: SaveState;
  flush: (leaving?: boolean) => Promise<boolean>; // 未保存の構造化情報をすぐ保存する(集計の前に呼ぶ)
};
const C = createContext<Ctx | null>(null);

export function useScorebookCtx(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error("useScorebookCtx は ScorebookProvider の内側で使ってください");
  return c;
}

const SAVE_DELAY_MS = 800;

export function ScorebookProvider({ base, initialInput, masters, href, save, children }: {
  base: GameDoc; initialInput: FlickInput | null; masters: MasterPlayer[]; href: string;
  save?: (input: FlickInput, leaving: boolean) => Promise<void>;
  children: ReactNode;
}) {
  const [initial] = useState<Core>(() => applyInput(base, initialInput));
  const toDoc = (core: Core) => flickGameDoc(base, core);
  const sb = useScorebook(initial, toDoc);
  const { homeAway, pas, lineups, participants, during } = sb.state;
  const masterNames = useMemo(() => new Map(masters.map((m) => [m.id, m.name])), [masters]);
  const { doc, nameOf, input } = useMemo(() => {
    const core: Core = { homeAway, pas, lineups, participants, during };
    const raw = flickGameDoc(base, core);
    const f = docNameResolver(raw, masterNames);
    const nameOf = (id: string) => f(id);
    return { doc: applyValidation(raw, nameOf), nameOf, input: inputOf(base, core) };
  }, [base, homeAway, pas, lineups, participants, during, masterNames]);

  // 自動保存: 構造化情報が最後に保存した内容から変わったら、少し待って保存する
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const savedJson = useRef(JSON.stringify(inputOf(base, initial)));
  const latest = useRef(input);
  latest.current = input;
  const flush = async (leaving = false): Promise<boolean> => {
    if (!save) return true;
    const json = JSON.stringify(latest.current);
    if (json === savedJson.current) return true;
    setSaveState("saving");
    try {
      await save(latest.current, leaving);
      savedJson.current = json;
      setSaveState("saved");
      return true;
    } catch {
      setSaveState("error");
      return false;
    }
  };
  const inputJson = JSON.stringify(input);
  useEffect(() => {
    if (!save || inputJson === savedJson.current) return;
    const t = setTimeout(() => void flush(), SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [inputJson]); // eslint-disable-line react-hooks/exhaustive-deps
  // 待ち時間のうちにタブを離れたり画面を閉じたりしても、未保存の分を落とさない
  useEffect(() => {
    const onHide = () => void flush(true);
    window.addEventListener("pagehide", onHide);
    return () => { window.removeEventListener("pagehide", onHide); void flush(true); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <C.Provider value={{ ...sb, doc, nameOf, masters, href, base, input, saveState, flush }}>{children}</C.Provider>;
}
