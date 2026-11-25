"use client";
// フリック入力の各画面(入力・オーダー・ボックス・テキスト・AI集計)で共有する状態。layout が持ち、各画面は useScorebookCtx で読む。
// base=下敷きの試合(公開版。未公開ならメタだけの空の試合)。その上に構造化情報(直した分・足した分)を重ねた全体を扱う。
// base と initialInput は、画面を開くたびにサーバーから取り直したものを渡す(GameFlick)。
// doc は全体に既存の検査(applyValidation)をかけたもの＝食い違いは要確認として打席に付く。
// save を渡すと、構造化情報が変わるたびに自動で保存する(ノートの自動保存と同じ役割)。
// journal を渡すと、まだ送れていない内容をその都度渡す(端末に残す用。送れたら null を渡す)。
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flickGameDoc } from "@/lib/flick/game";
import { applyInput, inputOf, paKey, type Core, type FlickInput } from "@/lib/flick/input";
import { docNameResolver } from "@/lib/names";
import { applyValidation } from "@/lib/ops/validate";
import type { GameDoc } from "@/lib/types/v2";
import type { MasterPlayer } from "@/lib/flick/lineup";
import { useScorebook } from "./useScorebook";

// conflict=ほかの画面が先に保存していた(この画面からの保存は止める。読み込み直すまで再開しない)
export type SaveState = "idle" | "saving" | "saved" | "error" | "conflict";
/** save が投げる: 保存先の版が、この画面の元にした版と違う */
export class SaveConflictError extends Error {}
type Ctx = ReturnType<typeof useScorebook> & {
  doc: GameDoc; nameOf: (id: string) => string; masters: MasterPlayer[];
  href: string; // タブの起点のURL
  base: GameDoc;
  input: FlickInput; // いまの構造化情報(下敷きに対して直した分・足した分)
  saveState: SaveState;
  flush: (leaving?: boolean) => Promise<boolean>; // 未保存の構造化情報をすぐ保存する(集計の前に呼ぶ)。保存できなければ false
};
const C = createContext<Ctx | null>(null);

export function useScorebookCtx(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error("useScorebookCtx は ScorebookProvider の内側で使ってください");
  return c;
}

const SAVE_DELAY_MS = 400;
const RETRY_MS = 5000;

export function ScorebookProvider({ base, initialInput, unsent = false, masters, href, save, journal, children }: {
  base: GameDoc; initialInput: FlickInput | null; masters: MasterPlayer[]; href: string;
  unsent?: boolean; // initialInput が、端末に残っていた未送信の内容(サーバーにはまだ無い)＝開いたらすぐ送る
  save?: (input: FlickInput, leaving: boolean) => Promise<void>;
  journal?: (input: FlickInput | null) => void;
  children: ReactNode;
}) {
  const [initial] = useState<Core>(() => applyInput(base, initialInput));
  const toDoc = (core: Core) => flickGameDoc(base, core);
  const [baseKeys] = useState(() => new Set(base.plate_appearances.map(paKey)));
  const sb = useScorebook(initial, toDoc, baseKeys);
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
  const savedJson = useRef(unsent ? "" : JSON.stringify(inputOf(base, initial)));
  const latest = useRef(input);
  latest.current = input;
  // 保存は1件ずつ順番に行う(同じ版を元にした保存が重なると、後の1件が「版が違う」で弾かれるため)
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const stopped = useRef(false); // 版が違うと言われたら、読み込み直すまで保存しない(古い内容で上書きしない)
  const saveNow = async (leaving: boolean): Promise<boolean> => {
    if (!save) return true;
    if (stopped.current) return false;
    const json = JSON.stringify(latest.current);
    if (json === savedJson.current) return true;
    setSaveState("saving");
    try {
      await save(latest.current, leaving);
      savedJson.current = json;
      if (JSON.stringify(latest.current) === json) journal?.(null); // 送れた(その後の変更も無い)＝端末の控えは要らない
      setSaveState("saved");
      return true;
    } catch (e) {
      if (e instanceof SaveConflictError) { stopped.current = true; setSaveState("conflict"); }
      else setSaveState("error");
      return false;
    }
  };
  const flush = (leaving = false): Promise<boolean> => {
    queue.current = queue.current.then(() => saveNow(leaving));
    return queue.current;
  };
  const inputJson = JSON.stringify(input);
  useEffect(() => {
    if (!save || inputJson === savedJson.current) return;
    journal?.(latest.current); // 送る前に、まず端末に残す(通信が切れていても、画面を閉じても失わない)
    const t = setTimeout(() => void flush(), SAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [inputJson]); // eslint-disable-line react-hooks/exhaustive-deps
  // 保存に失敗したら、少し待って自動でやり直す(通信が戻れば保存される)。
  // 送れていない内容は端末に残してあるので、離れるときの警告は出さない(止めない)
  useEffect(() => {
    if (saveState !== "error") return;
    const t = setTimeout(() => void flush(), RETRY_MS);
    return () => clearTimeout(t);
  }, [saveState]); // eslint-disable-line react-hooks/exhaustive-deps
  // 待ち時間のうちにタブを離れたり画面を閉じたりしても、未保存の分を落とさない
  useEffect(() => {
    const onHide = () => void flush(true);
    window.addEventListener("pagehide", onHide);
    return () => { window.removeEventListener("pagehide", onHide); void flush(true); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <C.Provider value={{ ...sb, doc, nameOf, masters, href, base, input, saveState, flush }}>{children}</C.Provider>;
}
