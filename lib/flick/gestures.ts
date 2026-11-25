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

/** 打者: 上=三振(→右 振り逃げ) / 下=四球(→左 敬遠) / 右=死球 / 左=犠打(→下 その他) */
export const BATTER: FlickDef<[DraftKind, DraftOpt]> = {
  branches: ["up", "down", "left"],
  menu: {
    first: { up: "三振", down: "四球", right: "死球", left: "犠打" },
    branches: {
      up: { up: "三振", right: "振り逃げ", down: "取消" },
      down: { down: "四球", left: "敬遠", up: "取消" },
      left: { left: "犠打", down: "その他", up: "取消" },
    },
  },
  map: {
    "up>up": ["K", {}], "up>right": ["K", { droppedK: true }],
    "down>down": ["BB", {}], "down>left": ["BB", { intentional: true }],
    "right>right": ["HBP", {}], "left>left": ["SH", {}], "left>down": ["other", {}],
  },
};

/** 走者: 上=盗塁 / 下=アウト(→左 盗塁死・右 牽制死) */
export const RUNNER: FlickDef<DuringEvent> = {
  branches: ["down"],
  menu: { first: { up: "盗塁", down: "アウト", left: "取消" }, branches: { down: { left: "盗塁死", right: "牽制死", up: "取消" } } },
  map: { "up>up": "SB", "down>left": "CS", "down>right": "PO" },
};

/** 投球(ファウルグラウンド): 右=暴投 / 上=捕逸 / 左=ボーク / 下=その他 */
export const PITCH: FlickDef<DuringEvent> = {
  branches: [],
  menu: { first: { right: "暴投", up: "捕逸", left: "ボーク", down: "その他" } },
  map: { "right>right": "WP", "up>up": "PB", "left>left": "BK", "down>down": "OTHER" },
};
