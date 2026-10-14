// 緊急地震速報の地図表現: 予想震度の地域塗り分け、警報地域の強調、P 波・S 波の到達円。

import { INTENSITY_COLOR, intensityRank, MAX_WAVE_DISTANCE_KM, waveRadius, type EewEvent, type Intensity } from '@hazard/shared';
import type maplibregl from 'maplibre-gl';
import { loadAreaIndex, normalizeAreaName, type AreaFeature } from './areaGeometry';
import { addIntensityLabelLayer, intensityLabels } from './quakeAreaLayers';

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
  map.addSource('eew-area-labels', { type: 'geojson', data: EMPTY });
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
  addIntensityLabelLayer(map, 'eew-area-label', 'eew-area-labels');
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

/** 発表中の緊急地震速報の対象地域を、地域ごとの最大予想震度で塗る */
export async function updateEewAreas(map: maplibregl.Map, eews: EewEvent[]) {
  const src = map.getSource<maplibregl.GeoJSONSource>('eew-areas');
  const labels = map.getSource<maplibregl.GeoJSONSource>('eew-area-labels');
  if (!src || !labels) return;
  if (!eews.some((e) => e.warnAreas.length)) {
    src.setData(EMPTY);
    labels.setData(EMPTY);
    return;
  }
  const { byName: areas } = await loadAreaIndex();
  const byName = new Map<string, { intensity: Intensity; warn: boolean }>();
  for (const e of eews) {
    for (const a of e.warnAreas) {
      const key = normalizeAreaName(a.name);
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
  const list: { feature: AreaFeature; intensity: Intensity }[] = [...byName].map(([key, v]) => ({ feature: areas.get(key)!, intensity: v.intensity }));
  labels.setData(intensityLabels(list));
}

// --- P 波・S 波の到達円 ---

const EARTH_RADIUS_KM = 6371;

/** 中心から半径 r km の円（測地線）をポリゴンで返す。津波の波紋でも使う */
export function circle(lng: number, lat: number, rKm: number, steps = 96): GeoJSON.Polygon {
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
