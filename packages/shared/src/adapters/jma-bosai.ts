// 気象庁 bosai の地震情報 JSON（www.jma.go.jp/bosai/quake/data/）から、地域（細分区域）ごとの震度を取り出す。
// 非公式の内部 API のため、構造が変わる可能性がある。

import { parseIntensity } from '../intensity';
import type { Intensity } from '../types';

/** list.json の 1 件 */
export interface JmaQuakeListEntry {
  /** 地震発生時刻 "2026-10-09T11:12:00+09:00" */
  at: string;
  /** 発表時刻 */
  rdt: string;
  /** EventID */
  eid: string;
  /** 情報の種類（震度速報 / 震源に関する情報 / 震源・震度情報 など） */
  ttl: string;
  /** 詳細 JSON のファイル名 */
  json: string;
  int?: unknown[];
}

export interface AreaIntensity {
  /** 地震情報／細分区域のコード（GIS データの code と一致） */
  code: string;
  name: string;
  intensity: Intensity;
}

/**
 * 発生時刻が近い地震の、震度を含む最新の情報を探す。
 * 地震の発生時刻は情報源によって秒単位で揃わないことがあるため、前後 maxDiffMs の範囲で探す。
 */
export function findJmaQuakeEntry(list: JmaQuakeListEntry[], originTime: string, maxDiffMs = 90_000): JmaQuakeListEntry | null {
  const target = Date.parse(originTime);
  const candidates = list.filter((e) => e.int?.length && Math.abs(Date.parse(e.at) - target) <= maxDiffMs);
  if (candidates.length === 0) return null;
  // 発生時刻が最も近い地震を選び、その中で最新の発表を使う
  const best = candidates.reduce((a, b) => (Math.abs(Date.parse(b.at) - target) < Math.abs(Date.parse(a.at) - target) ? b : a));
  return candidates.filter((e) => e.eid === best.eid).reduce((a, b) => (b.rdt > a.rdt ? b : a));
}

interface JmaDetail {
  Body?: {
    Intensity?: {
      Observation?: {
        Pref?: { Area?: { Code: string; Name: string; MaxInt?: string }[] }[];
      };
    };
  };
}

/** 詳細 JSON から地域ごとの最大震度を取り出す */
export function parseJmaAreaIntensities(detail: unknown): AreaIntensity[] {
  const prefs = (detail as JmaDetail)?.Body?.Intensity?.Observation?.Pref ?? [];
  return prefs.flatMap((p) =>
    (p.Area ?? []).flatMap((a) => {
      const intensity = parseIntensity(a.MaxInt);
      return intensity ? [{ code: a.Code, name: a.Name, intensity }] : [];
    }),
  );
}
