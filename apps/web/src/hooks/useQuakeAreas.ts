// 地震ごとの地域（細分区域）別の震度を、気象庁 bosai の地震情報から取得する。
// 気象庁にない地震（訓練リプレイなど）は、地震情報に含まれる地域名の震度で代用する。

import { findJmaQuakeEntry, parseJmaAreaIntensities, type AreaIntensity, type JmaQuakeListEntry, type QuakeEvent } from '@hazard/shared';
import { useEffect, useState } from 'react';

const BASE = 'https://www.jma.go.jp/bosai/quake/data/';
const LIST_TTL_MS = 60_000;

let listCache: { at: number; data: Promise<JmaQuakeListEntry[]> } | null = null;
/** eventKey + 発表時刻ごとの結果（続報で震度が増えたら取り直す） */
const areaCache = new Map<string, Promise<AreaIntensity[]>>();

function loadList(): Promise<JmaQuakeListEntry[]> {
  if (!listCache || Date.now() - listCache.at > LIST_TTL_MS) {
    const data = fetch(`${BASE}list.json`).then((r) => r.json() as Promise<JmaQuakeListEntry[]>);
    listCache = { at: Date.now(), data };
    data.catch(() => (listCache = null));
  }
  return listCache.data;
}

async function loadAreas(q: QuakeEvent): Promise<AreaIntensity[]> {
  const entry = findJmaQuakeEntry(await loadList(), q.originTime);
  if (!entry) return [];
  const detail = await fetch(BASE + entry.json).then((r) => r.json());
  return parseJmaAreaIntensities(detail);
}

/** 地震情報に含まれる地域単位の震度（震度速報・訓練リプレイ）。コードがないので名前で照合する */
function areasFromPoints(q: QuakeEvent): AreaIntensity[] {
  return q.points.filter((p) => p.isArea).map((p) => ({ code: '', name: p.name, intensity: p.intensity }));
}

export function useQuakeAreas(q: QuakeEvent | undefined): AreaIntensity[] {
  const [areas, setAreas] = useState<{ key: string; areas: AreaIntensity[] } | null>(null);
  const key = q ? `${q.eventKey}@${q.issuedAt}` : null;

  useEffect(() => {
    if (!q || !key) return;
    let cancelled = false;
    const fallback = areasFromPoints(q);
    // 訓練リプレイ・デモは気象庁にデータがない
    if (q.source === 'demo') {
      setAreas({ key, areas: fallback });
      return;
    }
    let p = areaCache.get(key);
    if (!p) {
      p = loadAreas(q).catch(() => []);
      areaCache.set(key, p);
    }
    p.then((found) => {
      if (!cancelled) setAreas({ key, areas: found.length ? found : fallback });
    });
    return () => {
      cancelled = true;
    };
    // key が変わったときだけ取り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return areas && areas.key === key ? areas.areas : [];
}
