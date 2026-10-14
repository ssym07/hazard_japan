// 津波警報・注意報の地図表現: 対象区域の海岸線の色分けと点滅、震源から海岸へ広がる波紋、
// 警報以上の区域の札（高さ・到達時刻）。
// 波紋は発表中であることを示す演出で、実際の津波の伝わる速さや到達時刻を表すものではない。

import type { LatLng, TsunamiArea, TsunamiEvent, TsunamiGrade } from '@hazard/shared';
import type maplibregl from 'maplibre-gl';
import { formatHM } from '../format';
import { normalizeAreaName } from './areaGeometry';
import { circle } from './eewLayers';

/** 地図に描く等級（「津波予報（若干の海面変動）」は描かない） */
type DrawnGrade = Exclude<TsunamiGrade, 'forecast'>;

/** 気象庁の配色（大津波警報: 紫、津波警報: 赤、津波注意報: 黄）を暗い地図向けに明るくしたもの */
const COLOR: Record<DrawnGrade, string> = {
  'major-warning': '#d946ef',
  warning: '#ef4444',
  advisory: '#facc15',
};

/** 強いほど大きい */
const RANK: Record<DrawnGrade, number> = { 'major-warning': 3, warning: 2, advisory: 1 };

/** 海岸線の点滅の周期（ms）。重い警報ほど速く点滅する */
const BLINK_MS: Record<DrawnGrade, number> = { 'major-warning': 800, warning: 1000, advisory: 1400 };
const GRADES = Object.keys(RANK) as DrawnGrade[];

const colorExpr = [
  'match',
  ['get', 'grade'],
  ...Object.entries(COLOR).flat(),
  '#94a3b8',
] as unknown as maplibregl.ExpressionSpecification;

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** 地震情報の塗り分けより上、緊急地震速報より下に置く */
export function addTsunamiLayers(map: maplibregl.Map) {
  map.addSource('tsunami-coasts', { type: 'geojson', data: EMPTY });
  map.addSource('tsunami-ripples', { type: 'geojson', data: EMPTY });
  map.addSource('tsunami-labels', { type: 'geojson', data: EMPTY });
  map.addLayer({
    id: 'tsunami-ripple-fill',
    type: 'fill',
    source: 'tsunami-ripples',
    paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['*', 0.08, ['get', 'fade']] },
  });
  map.addLayer({
    id: 'tsunami-ripple',
    type: 'line',
    source: 'tsunami-ripples',
    paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-opacity': ['*', 0.9, ['get', 'fade']] },
  });
  // 不透明度を毎フレーム変えて点滅させる
  map.addLayer({
    id: 'tsunami-line',
    type: 'line',
    source: 'tsunami-coasts',
    layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'rank'] },
    paint: { 'line-color': colorExpr, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 3, 8, 6] },
  });
}

/** 警報以上の区域の札。震度の数字に隠れないよう、ほかのレイヤーをすべて追加したあとに呼ぶ */
export function addTsunamiLabelLayer(map: maplibregl.Map) {
  map.addLayer({
    id: 'tsunami-label',
    type: 'symbol',
    source: 'tsunami-labels',
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 8, 14],
      'text-line-height': 1.15,
      'symbol-sort-key': ['-', 0, ['get', 'rank']],
      'text-allow-overlap': false,
    },
    paint: { 'text-color': '#ffffff', 'text-halo-color': colorExpr, 'text-halo-width': 3 },
  });
}

// --- 対象区域 ---

type CoastFeature = GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString, { code: string; name: string }>;

let coastPromise: Promise<Map<string, CoastFeature>> | null = null;

/** 津波予報区の海岸線（scripts/build-tsunami-areas.sh で生成）。津波の情報が出たときに初めて読み込む */
function loadCoasts(): Promise<Map<string, CoastFeature>> {
  coastPromise ??= fetch('/geo/tsunami-areas.json')
    .then((r) => r.json() as Promise<GeoJSON.FeatureCollection<CoastFeature['geometry'], CoastFeature['properties']>>)
    .then((fc) => new Map((fc.features as CoastFeature[]).filter((f) => f.geometry).map((f) => [normalizeAreaName(f.properties.name), f])));
  coastPromise.catch(() => (coastPromise = null));
  return coastPromise;
}

const lines = (g: CoastFeature['geometry']): GeoJSON.Position[][] => (g.type === 'LineString' ? [g.coordinates] : g.coordinates);

/** 札の位置: 最も長い線の中ほどの頂点 */
function labelPoint(g: CoastFeature['geometry']): GeoJSON.Position {
  const line = lines(g).reduce((a, b) => (b.length > a.length ? b : a));
  return line[Math.floor(line.length / 2)]!;
}

function distanceKm([lng1, lat1]: GeoJSON.Position, [lng2, lat2]: GeoJSON.Position): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2! - lat1!) * r) / 2) ** 2 + Math.cos(lat1! * r) * Math.cos(lat2! * r) * Math.sin(((lng2! - lng1!) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

function arrivalText(a: TsunamiArea): string {
  if (a.firstArrival === 'arrived') return '到達';
  if (a.firstArrival === 'soon' || a.immediate) return 'ただちに';
  return a.firstArrival ? `${formatHM(a.firstArrival)}頃` : '';
}

/** 地図に描いた津波の情報。表示範囲の調整と波紋に使う */
export interface TsunamiScene {
  /** 描いた海岸線と震源を含む範囲 [[西, 南], [東, 北]] */
  bounds: [[number, number], [number, number]];
  /** 最も重い等級（波紋の色） */
  top: DrawnGrade;
  /** 震源から最も遠い海岸までの距離。波紋はここまで広げる */
  reachKm: number;
}

/** 発表中の津波警報・注意報の区域を描く。描くものがなければ消して null を返す */
export async function updateTsunamiAreas(map: maplibregl.Map, tsunami: TsunamiEvent | null, origin: LatLng | null): Promise<TsunamiScene | null> {
  const coastsSrc = map.getSource<maplibregl.GeoJSONSource>('tsunami-coasts');
  const labelsSrc = map.getSource<maplibregl.GeoJSONSource>('tsunami-labels');
  if (!coastsSrc || !labelsSrc) return null;
  const areas = tsunami && !tsunami.cancelled ? tsunami.areas.filter((a): a is TsunamiArea & { grade: DrawnGrade } => a.grade !== 'forecast') : [];
  const clear = () => {
    coastsSrc.setData(EMPTY);
    labelsSrc.setData(EMPTY);
    return null;
  };
  if (areas.length === 0) return clear();

  const coasts = await loadCoasts();
  const matched = areas.flatMap((a) => {
    const feature = coasts.get(normalizeAreaName(a.name));
    return feature ? [{ area: a, feature }] : [];
  });
  if (matched.length === 0) return clear();

  coastsSrc.setData({
    type: 'FeatureCollection',
    features: matched.map(({ area, feature }) => ({ ...feature, properties: { ...feature.properties, grade: area.grade, rank: RANK[area.grade] } })),
  });
  labelsSrc.setData({
    type: 'FeatureCollection',
    features: matched
      .filter(({ area }) => area.grade !== 'advisory')
      .map(({ area, feature }) => {
        const detail = [area.maxHeight?.normalize('NFKC'), arrivalText(area)].filter(Boolean).join(' ');
        return {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: labelPoint(feature.geometry) },
          properties: { grade: area.grade, rank: RANK[area.grade], label: detail ? `${area.name}\n${detail}` : area.name },
        };
      }),
  });

  const points = matched.flatMap(({ feature }) => lines(feature.geometry).flat());
  const center = origin ? [origin.lng, origin.lat] : null;
  const lngs = [...points.map((p) => p[0]!), ...(center ? [center[0]!] : [])];
  const lats = [...points.map((p) => p[1]!), ...(center ? [center[1]!] : [])];
  return {
    bounds: [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ],
    top: matched.map(({ area }) => area.grade).reduce((a, b) => (RANK[b] > RANK[a] ? b : a)),
    reachKm: center ? Math.min(Math.max(...points.map((p) => distanceKm(center, p))), 1500) : 0,
  };
}

// --- アニメーション ---

/** 波紋 1 本が震源から海岸に届くまでの時間 */
const RIPPLE_MS = 4500;
const RIPPLE_COUNT = 3;

function rippleFeatures(origin: LatLng, scene: TsunamiScene, now: number): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (let i = 0; i < RIPPLE_COUNT; i++) {
    const phase = (now / RIPPLE_MS + i / RIPPLE_COUNT) % 1;
    const km = scene.reachKm * phase;
    if (km < 1) continue;
    features.push({
      type: 'Feature',
      geometry: circle(origin.lng, origin.lat, km),
      // 広がるにつれて薄くする
      properties: { color: COLOR[scene.top], fade: 1 - phase },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** 等級ごとの値を選ぶ式 */
const byGrade = (f: (g: DrawnGrade) => number) =>
  ['match', ['get', 'grade'], ...GRADES.flatMap((g) => [g, f(g)]), 0] as unknown as maplibregl.ExpressionSpecification;

/** 点滅の濃さ: 周期の前半は点灯、後半は薄くする（切り替わりは少しなめらかに） */
function blinkOpacity(now: number, period: number): number {
  const phase = (now % period) / period;
  const on = Math.min(1, Math.max(0, Math.cos(2 * Math.PI * phase) * 3 + 0.5));
  return 0.15 + 0.85 * on;
}

/** アニメーションを 1 コマ進める */
export function animateTsunami(map: maplibregl.Map, scene: TsunamiScene, origin: LatLng | null, now: number) {
  map.setPaintProperty('tsunami-line', 'line-opacity', byGrade((g) => blinkOpacity(now, BLINK_MS[g])));
  const ripples = map.getSource<maplibregl.GeoJSONSource>('tsunami-ripples');
  if (origin && scene.reachKm > 0) ripples?.setData(rippleFeatures(origin, scene, now));
}

export function clearTsunamiRipples(map: maplibregl.Map) {
  map.getSource<maplibregl.GeoJSONSource>('tsunami-ripples')?.setData(EMPTY);
}
