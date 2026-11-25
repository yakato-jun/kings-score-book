// 守備図の座標(正方形の守備図に対する %)。本塁=下中央。各部品はここを参照する。
import type { Base } from "./model";

export type Pt = [number, number];

export const POS_XY: Record<string, Pt> = {
  "7": [24, 18], "8": [50, 8], "9": [76, 18],
  "6": [33, 32], "4": [67, 32], "5": [24, 47], "3": [76, 47],
  "1": [50, 60], "2": [50, 97],
};

export const BASE_XY: Record<Base | "H", Pt> = { H: [50, 84], "1": [74, 60], "2": [50, 38], "3": [26, 60] };

/** 投球イベントのボタン(本塁左下のファウルグラウンド) */
export const PITCH_XY: Pt = [12, 92];

export const POS_LABEL: Record<string, string> = {
  "1": "投", "2": "捕", "3": "一", "4": "二", "5": "三", "6": "遊", "7": "左", "8": "中", "9": "右",
};
