// JMA2001 走時表から、地震発生後の経過時間に対する P 波・S 波の到達範囲（震央距離）を求める。
// 表は scripts/build-traveltime.py で生成する。

import table from './data/tjma2001.json';

const { depths, distances, p, s } = table as { depths: number[]; distances: number[]; p: number[][]; s: number[][] };

/** 深さ方向に線形補間した走時の列を返す */
function columnAt(rows: number[][], depthKm: number): number[] {
  const d = Math.min(Math.max(depthKm, depths[0]!), depths[depths.length - 1]!);
  let i = depths.findIndex((z) => z >= d);
  if (i <= 0) return rows[0]!;
  const z0 = depths[i - 1]!;
  const z1 = depths[i]!;
  const w = (d - z0) / (z1 - z0);
  const a = rows[i - 1]!;
  const b = rows[i]!;
  return a.map((t, k) => t + (b[k]! - t) * w);
}

/** 走時が elapsedSec になる震央距離（km）。まだ地表に達していなければ null */
function radiusFor(times: number[], elapsedSec: number): number | null {
  if (elapsedSec < times[0]!) return null;
  for (let k = 1; k < times.length; k++) {
    if (times[k]! >= elapsedSec) {
      const t0 = times[k - 1]!;
      const t1 = times[k]!;
      const d0 = distances[k - 1]!;
      const d1 = distances[k]!;
      return t1 === t0 ? d1 : d0 + ((elapsedSec - t0) / (t1 - t0)) * (d1 - d0);
    }
  }
  return distances[distances.length - 1]!;
}

export interface WaveRadius {
  /** P 波（初期微動）の到達範囲 km */
  p: number | null;
  /** S 波（主要動）の到達範囲 km */
  s: number | null;
}

/** 地震発生から elapsedSec 秒後の P/S 波の到達範囲（震央距離 km） */
export function waveRadius(depthKm: number, elapsedSec: number): WaveRadius {
  return {
    p: radiusFor(columnAt(p, depthKm), elapsedSec),
    s: radiusFor(columnAt(s, depthKm), elapsedSec),
  };
}

/** 表の最大震央距離（km）。これを超えたら波の表示をやめる */
export const MAX_WAVE_DISTANCE_KM = distances[distances.length - 1]!;
