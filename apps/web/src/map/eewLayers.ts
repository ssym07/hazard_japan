// 緊急地震速報の地図表現: 予想震度の地域塗り分け、警報地域の強調、P 波・S 波の到達円。

import { INTENSITY_COLOR, intensityRank, MAX_WAVE_DISTANCE_KM, waveRadius, type EewEvent, type Intensity } from '@hazard/shared';
import type maplibregl from 'maplibre-gl';

const INTENSITY_ORDER: Intensity[] = ['1', '2', '3', '4', '5-', '5-?', '5+', '6-', '6+', '7'];
const intensityColor = [
  'match',
  ['get', 'intensity'],
  ...INTENSITY_ORDER.flatMap((i) => [i, INTENSITY_COLOR[i].bg]),
  '#9ca3af',
] as unknown as maplibregl.ExpressionSpecification;

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** 震源レイヤーより下に置くため、addOverlays の最初に呼ぶ */
export function addEewLayers(map: maplibregl.Map) {
  map.addSource('eew-areas', { type: 'geojson', data: EMPTY });
  map.addSource('eew-waves', { type: 'geojson', data: EMPTY });
  map.addLayer({
    id: 'eew-area-fill',
    type: 'fill',
    source: 'eew-areas',
    paint: { 'fill-color': intensityColor, 'fill-opacity': 0.55 },
  });
  map.addLayer({
    id: 'eew-area-warn',
    type: 'line',
    source: 'eew-areas',
    filter: ['get', 'warn'],
    paint: { 'line-color': '#ef4444', 'line-width': 2.5 },
  });
  map.addLayer({
    id: 'eew-wave-s-fill',
    type: 'fill',
    source: 'eew-waves',
    filter: ['==', ['get', 'wave'], 's'],
    paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.1 },
  });
  map.addLayer({
    id: 'eew-wave-s',
    type: 'line',
    source: 'eew-waves',
    filter: ['==', ['get', 'wave'], 's'],
    paint: { 'line-color': '#f87171', 'line-width': 2.5 },
  });
  map.addLayer({
    id: 'eew-wave-p',
    type: 'line',
    source: 'eew-waves',
    filter: ['==', ['get', 'wave'], 'p'],
    paint: { 'line-color': '#60a5fa', 'line-width': 1.8, 'line-dasharray': [2, 1.5] },
  });
}

// --- 予想震度の地域 ---

type AreaCollection = GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon, { code: string; name: string }>;

let areasPromise: Promise<Map<string, AreaCollection['features'][number]>> | null = null;

/** 地域名の表記ゆれ（全角数字など）を吸収する */
const normalize = (name: string) => name.normalize('NFKC').replace(/\s/g, '');

/** 地震情報／細分区域のポリゴン（scripts/build-eew-areas.sh で生成）。初回の緊急地震速報で読み込む */
function loadAreas() {
  areasPromise ??= fetch('/geo/eew-areas.json')
    .then((r) => r.json() as Promise<AreaCollection>)
    .then((fc) => new Map(fc.features.map((f) => [normalize(f.properties.name), f])));
  return areasPromise;
}

/** 発表中の緊急地震速報の対象地域を、地域ごとの最大予想震度で塗る */
export async function updateEewAreas(map: maplibregl.Map, eews: EewEvent[]) {
  const src = map.getSource<maplibregl.GeoJSONSource>('eew-areas');
  if (!src) return;
  if (!eews.some((e) => e.warnAreas.length)) {
    src.setData(EMPTY);
    return;
  }
  const areas = await loadAreas();
  const byName = new Map<string, { intensity: Intensity; warn: boolean }>();
  for (const e of eews) {
    for (const a of e.warnAreas) {
      const key = normalize(a.name);
      // 震度幅の上限で塗る（「〜程度以上」は下限）
      const intensity = a.intensity ? (a.intensity.to === 'over' ? a.intensity.from : a.intensity.to) : null;
      if (!intensity || !areas.has(key)) continue;
      const cur = byName.get(key);
      if (!cur || intensityRank(intensity) > intensityRank(cur.intensity)) byName.set(key, { intensity, warn: e.isWarning || !!cur?.warn });
    }
  }
  src.setData({
    type: 'FeatureCollection',
    features: [...byName].map(([key, v]) => ({ ...areas.get(key)!, properties: { ...areas.get(key)!.properties, ...v } })),
  });
}

// --- P 波・S 波の到達円 ---

const EARTH_RADIUS_KM = 6371;

/** 中心から半径 r km の円（測地線）をポリゴンで返す */
function circle(lng: number, lat: number, rKm: number, steps = 96): GeoJSON.Polygon {
  const φ1 = (lat * Math.PI) / 180;
  const λ1 = (lng * Math.PI) / 180;
  const δ = rKm / EARTH_RADIUS_KM;
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const θ = (i / steps) * 2 * Math.PI;
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
    const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
    ring.push([(λ2 * 180) / Math.PI, (φ2 * 180) / Math.PI]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

/** 現在時刻での P/S 波の到達円。すべて表の範囲を超えたら空になる */
export function waveFeatures(eews: EewEvent[], now: number): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const e of eews) {
    if (!e.hypocenter || e.status === 'cancelled') continue;
    const elapsed = (now - Date.parse(e.originTime)) / 1000;
    const { lat, lng } = e.hypocenter.position;
    const r = waveRadius(e.hypocenter.depthKm ?? 10, elapsed);
    for (const [wave, km] of [
      ['p', r.p],
      ['s', r.s],
    ] as const) {
      if (km != null && km > 0 && km < MAX_WAVE_DISTANCE_KM) {
        features.push({ type: 'Feature', geometry: circle(lng, lat, km), properties: { wave, eventKey: e.eventKey } });
      }
    }
  }
  return { type: 'FeatureCollection', features };
}
