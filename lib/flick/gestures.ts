// フリックの結果("1段目>2段目")を入力の意味に対応づける表と、各起点のメニュー表示。
import type { DraftKind, DraftOpt, DuringEvent } from "./model";

export type Dir4 = "up" | "down" | "left" | "right";
export type Menu4 = Partial<Record<Dir4, string>>;
export interface FlickMenuDef { first: Menu4; branches?: Partial<Record<Dir4, Menu4>> }
/** 起点ごとの定義: 2段目を持つ1段目の方向・メニュー・結果→意味 */
export interface FlickDef<T> { branches: Dir4[]; menu: FlickMenuDef; map: Partial<Record<string, T>> }

/** 守備位置: 上=飛球(→上 フライ/左 ライナー/右 邪飛) / 右=安打(→右 単/上 二/左 三/下 本) / 下=ゴロ / 左=失策 */
export const FIELDER: FlickDef<[DraftKind, DraftOpt]> = {
  branches: ["up", "right"],
  menu: {
    first: { up: "飛球", down: "ゴロ", left: "失策", right: "安打" },
    branches: {
      up: { up: "フライ", left: "ライナー", right: "邪飛", down: "取消" },
      right: { right: "単打", up: "二塁打", left: "三塁打", down: "本塁打" },
    },
  },
  map: {
    "down>down": ["ground", {}], "left>left": ["error", {}],
    "up>up": ["fly", {}], "up>left": ["fly", { liner: true }], "up>right": ["fly", { foul: true }],
    "right>right": ["hit", { bases: 1 }], "right>up": ["hit", { bases: 2 }], "right>left": ["hit", { bases: 3 }], "right>down": ["hit", { bases: 4 }],
  },
};

/** 打席の結果(打球が飛ばないもの): 上=三振(→右 振り逃げ・暴投 / 左 振り逃げ・捕逸) / 下=四球(→左 敬遠) / 右=死球 / 左=犠打 */
export const BATTER: FlickDef<[DraftKind, DraftOpt]> = {
  branches: ["up", "down"],
  menu: {
    first: { up: "三振", down: "四球", right: "死球", left: "犠打" },
    branches: {
      up: { up: "三振", right: "振り逃げ（暴投）", left: "振り逃げ（捕逸）", down: "取消" },
      down: { down: "四球", left: "敬遠", up: "取消" },
    },
  },
  map: {
    "up>up": ["K", {}], "up>right": ["K", { droppedK: true, droppedBy: "WP" }], "up>left": ["K", { droppedK: true, droppedBy: "PB" }],
    "down>down": ["BB", {}], "down>left": ["BB", { intentional: true }],
    "right>right": ["HBP", {}], "left>left": ["SH", {}],
  },
};

/** 走者: 上=盗塁 / 下=アウト(→左 盗塁死・右 牽制死) */
export const RUNNER: FlickDef<DuringEvent> = {
  branches: ["down"],
  menu: { first: { up: "盗塁", down: "アウト", left: "取消" }, branches: { down: { left: "盗塁死", right: "牽制死", up: "取消" } } },
  map: { "up>up": "SB", "down>left": "CS", "down>right": "PO" },
};

/** 打席の途中の出来事と「その他」で入るもの。during=打席は続く出来事 / pa=打席が終わる結果 */
export type PitchPick = { during: DuringEvent } | { pa: [DraftKind, DraftOpt] };

/**
 * 打席の途中の出来事: 右=暴投 / 上=捕逸 / 左=ボーク / 下=その他(→左 打者アウト・右 打者出塁・下 走者イベント=打者はそのまま、走者だけ動く)
 * 「その他」は、決まった種類に入らない出来事の入口。1か所にまとめ、起きた結果(打者がどうなったか)で分ける
 */
export const PITCH: FlickDef<PitchPick> = {
  branches: ["down"],
  menu: {
    first: { right: "暴投", up: "捕逸", left: "ボーク", down: "その他" },
    branches: { down: { left: "打者アウト", right: "打者出塁", down: "走者イベント", up: "取消" } },
  },
  map: {
    "right>right": { during: "WP" }, "up>up": { during: "PB" }, "left>left": { during: "BK" },
    "down>left": { pa: ["other", { out: true }] }, "down>right": { pa: ["other", {}] }, "down>down": { during: "OTHER" },
  },
};
