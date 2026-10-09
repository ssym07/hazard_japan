// 地震情報の地域（細分区域）別震度の塗り分けと、震度ラベル。

import { INTENSITY_COLOR, INTENSITY_LABEL, intensityRank, type AreaIntensity, type Intensity } from '@hazard/shared';
import type maplibregl from 'maplibre-gl';
import { labelPoint, loadAreaIndex, normalizeAreaName, type AreaFeature } from './areaGeometry';

const INTENSITY_ORDER: Intensity[] = ['1', '2', '3', '4', '5-', '5-?', '5+', '6-', '6+', '7'];
const colorBy = (prop: string) =>
  ['match', ['get', prop], ...INTENSITY_ORDER.flatMap((i) => [i, INTENSITY_COLOR[i].bg]), '#9ca3af'] as unknown as maplibregl.ExpressionSpecification;
const textColorBy = (prop: string) =>
  ['match', ['get', prop], ...INTENSITY_ORDER.flatMap((i) => [i, INTENSITY_COLOR[i].fg]), '#111'] as unknown as maplibregl.ExpressionSpecification;

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** 緊急地震速報のレイヤーより下、震源の丸より下に置く */
export function addQuakeAreaLayers(map: maplibregl.Map) {
  map.addSource('quake-areas', { type: 'geojson', data: EMPTY });
  map.addSource('quake-area-labels', { type: 'geojson', data: EMPTY });
  map.addLayer({
    id: 'quake-area-fill',
    type: 'fill',
    source: 'quake-areas',
    paint: { 'fill-color': colorBy('intensity'), 'fill-opacity': 0.6 },
  });
  map.addLayer({
    id: 'quake-area-line',
    type: 'line',
    source: 'quake-areas',
    paint: { 'line-color': '#0f172a', 'line-width': 0.8, 'line-opacity': 0.6 },
  });
  addIntensityLabelLayer(map, 'quake-area-label', 'quake-area-labels');
}

/** 地域の中心に震度の数字を出すレイヤー（観測震度・予想震度で共用）。強い震度を優先して表示する */
export function addIntensityLabelLayer(map: maplibregl.Map, id: string, source: string) {
  map.addLayer({
    id,
    type: 'symbol',
    source,
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 8, 16],
      'symbol-sort-key': ['-', 0, ['get', 'rank']],
      'text-allow-overlap': false,
    },
    paint: {
      'text-color': textColorBy('intensity'),
      'text-halo-color': colorBy('intensity'),
      'text-halo-width': 3,
    },
  });
}

/** 地域ごとの震度から、ラベル用の点データを作る */
export function intensityLabels(list: { feature: AreaFeature; intensity: Intensity }[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: list.map(({ feature, intensity }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: labelPoint(feature.geometry) },
      properties: { intensity, label: INTENSITY_LABEL[intensity], rank: intensityRank(intensity) },
    })),
  };
}

/** 地域別の震度で塗る。areas が空なら塗り分けを消す */
export async function updateQuakeAreas(map: maplibregl.Map, areas: AreaIntensity[]) {
  const fill = map.getSource<maplibregl.GeoJSONSource>('quake-areas');
  const labels = map.getSource<maplibregl.GeoJSONSource>('quake-area-labels');
  if (!fill || !labels) return;
  if (areas.length === 0) {
    fill.setData(EMPTY);
    labels.setData(EMPTY);
    return;
  }
  const index = await loadAreaIndex();
  // 同じ地域が複数回出る場合は強い方を採る
  const matched = new Map<string, { feature: AreaFeature; intensity: Intensity }>();
  for (const a of areas) {
    const feature = (a.code && index.byCode.get(a.code)) || index.byName.get(normalizeAreaName(a.name));
    if (!feature) continue;
    const key = feature.properties.code;
    const cur = matched.get(key);
    if (!cur || intensityRank(a.intensity) > intensityRank(cur.intensity)) matched.set(key, { feature, intensity: a.intensity });
  }
  const list = [...matched.values()];
  fill.setData({
    type: 'FeatureCollection',
    features: list.map(({ feature, intensity }) => ({ ...feature, properties: { ...feature.properties, intensity } })),
  });
  labels.setData(intensityLabels(list));
}
