// 気象警報と河川の氾濫の地図表現。
//   区域: 警報以上（レベル３相当以上）の市町村等に、黄色系の斜線と破線の縁取りを付ける。
//         絵柄のある種類（波浪など）は、区域の中ほどに災害アイコンを置く（警報以上のみ。注意報は出さない）。
//   河川: 氾濫の情報が出ている指定河川を、黄色系の太い線で描き、川の中ほどに災害アイコンと札を置く。
// 地震の震度（ベタ塗り＋数字）と見分けがつくよう、気象の情報は「黄色系・斜線・破線・アイコン」で表す。
// 段階（レベル２〜５）は、黄色の濃さ・斜線の密度・アイコンのレベル番号で示す。

import { maxWarningLevel, type AreaWarning, type RiverFlood, type WarningLevel } from '@hazard/shared';
import type maplibregl from 'maplibre-gl';
import { labelPoint } from './areaGeometry';
import { dominantKind, hazardIconId, paletteOf, PALETTES, pickIconKind, registerHazardIcons, type WarningPalette } from './hazardIcons';

const LEVELS: WarningLevel[] = [2, 3, 4, 5];

const PALETTE_KEYS = Object.keys(PALETTES) as WarningPalette[];

/**
 * 段階と系統（palette）に応じた色の式。palette がない地物（河川など）は黄色系。
 * 大雪の区域は palette: 'snow' でローズ系になる
 */
const levelColor = [
  'match',
  ['coalesce', ['get', 'palette'], 'weather'],
  ...PALETTE_KEYS.flatMap((p) => [p, ['match', ['get', 'level'], ...LEVELS.flatMap((l) => [l, PALETTES[p][l]]), PALETTES[p][2]]]),
  PALETTES.weather[2],
] as unknown as maplibregl.ExpressionSpecification;

/** 黄色の上に載せる文字・縁取りの色 */
const INK = '#1c1917';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** 段階ごとの斜線の間隔（px）と線の太さ。段階が上がるほど密で太くする */
const HATCH: Record<WarningLevel, { period: number; width: number; alpha: number }> = {
  2: { period: 12, width: 2, alpha: 150 },
  3: { period: 10, width: 2, alpha: 190 },
  4: { period: 8, width: 3, alpha: 220 },
  5: { period: 6, width: 3, alpha: 255 },
};

/** 右上がりの斜線の模様（系統・段階の色） */
function hatchImage(palette: WarningPalette, level: WarningLevel): { width: number; height: number; data: Uint8Array } {
  const { period: size, width, alpha } = HATCH[level];
  const hex = PALETTES[palette][level];
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const on = (x + y) % size < width;
      data.set(on ? [...rgb, alpha] : [0, 0, 0, 0], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

/** 区域の表示。地震の塗り分けより下に置く（地震・津波の情報を優先して見せる） */
export function addWarningAreaLayers(map: maplibregl.Map) {
  registerHazardIcons(map);
  for (const p of PALETTE_KEYS) {
    for (const l of LEVELS) if (!map.hasImage(`warning-hatch-${p}-${l}`)) map.addImage(`warning-hatch-${p}-${l}`, hatchImage(p, l));
  }
  map.addSource('warning-areas', { type: 'geojson', data: EMPTY });
  // ごく薄い下地（斜線のすき間が地図の色のままだと区域の範囲が分かりにくいため）
  map.addLayer({
    id: 'warning-area-fill',
    type: 'fill',
    source: 'warning-areas',
    paint: { 'fill-color': levelColor, 'fill-opacity': ['match', ['get', 'level'], 5, 0.28, 4, 0.2, 0.12] },
  });
  map.addLayer({
    id: 'warning-area-hatch',
    type: 'fill',
    source: 'warning-areas',
    paint: { 'fill-pattern': ['concat', 'warning-hatch-', ['get', 'palette'], '-', ['to-string', ['get', 'level']]] as unknown as maplibregl.ExpressionSpecification },
  });
  map.addLayer({
    id: 'warning-area-line',
    type: 'line',
    source: 'warning-areas',
    paint: {
      'line-color': levelColor,
      'line-width': ['match', ['get', 'level'], 5, 2, 4, 1.6, 1],
      'line-dasharray': [3, 2],
      'line-opacity': 0.9,
    },
  });
}

/** 氾濫の情報が出ている河川の線。地震の塗り分けより上、緊急地震速報より下に置く */
export function addRiverLayers(map: maplibregl.Map) {
  map.addSource('rivers-active', { type: 'geojson', data: EMPTY });
  // 本線の太さ（px）に extra を足した太さ。ズーム 7 で レベル２ ≈ 2.5px、レベル５ ≈ 3.6px。
  // 実際の川幅に近い見た目にするため細めにし、段階の差は色・点滅・アイコンで示す
  const width = (extra: number) =>
    ['interpolate', ['linear'], ['zoom'], 4, ['+', 1.2 + extra, ['*', 0.2, ['get', 'level']]], 10, ['+', 2.5 + extra, ['*', 0.5, ['get', 'level']]]] as unknown as maplibregl.ExpressionSpecification;
  // 光の帯（地図の上で川筋が目立つように）
  map.addLayer({
    id: 'river-glow',
    type: 'line',
    source: 'rivers-active',
    layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'level'] },
    paint: { 'line-color': levelColor, 'line-width': width(5), 'line-blur': 4, 'line-opacity': 0.35 },
  });
  // 濃い縁取り（黄色の線を、黄色の斜線の区域の上でも地図から浮かせる）
  map.addLayer({
    id: 'river-casing',
    type: 'line',
    source: 'rivers-active',
    layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'level'] },
    paint: { 'line-color': '#0f2744', 'line-width': width(3) },
  });
  map.addLayer({
    id: 'river-line',
    type: 'line',
    source: 'rivers-active',
    layout: { 'line-join': 'round', 'line-cap': 'round', 'line-sort-key': ['get', 'level'] },
    paint: { 'line-color': levelColor, 'line-width': width(0) },
  });
}

/** 河川名と区域名の札。ほかのレイヤーをすべて追加したあとに呼ぶ */
export function addWarningLabelLayers(map: maplibregl.Map) {
  // 区域の災害アイコンと札（警報以上の区域のみ）。アイコンが重なる所は地図側で間引き、段階の高い区域を優先する。
  // 注意報は全国で常に数百区域あり、地図が埋まるので出さない（右の列の一覧で確認する）
  map.addSource('warning-area-labels', { type: 'geojson', data: EMPTY });
  const areaSymbol = (id: string, filter: maplibregl.FilterSpecification, minzoom: number): maplibregl.SymbolLayerSpecification => ({
    id,
    type: 'symbol',
    source: 'warning-area-labels',
    minzoom,
    filter,
    layout: {
      'icon-image': ['get', 'icon'],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.32, 8, 0.5, 11, 0.65],
      'icon-anchor': 'bottom',
      'icon-padding': 1,
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 5.5, 10, 9, 13],
      'text-line-height': 1.15,
      'text-anchor': 'top',
      'text-offset': [0, 0.2],
      // 文字が入らない所でもアイコンは出す
      'text-optional': true,
      'symbol-sort-key': ['-', 0, ['get', 'level']],
    },
    paint: { 'text-color': INK, 'text-halo-color': levelColor, 'text-halo-width': 2.5 },
  });
  map.addLayer(areaSymbol('warning-area-label', ['>=', ['get', 'level'], 3], 0));
  map.addLayer({
    id: 'river-label',
    type: 'symbol',
    source: 'rivers-active',
    minzoom: 7,
    layout: {
      'symbol-placement': 'line',
      // 川沿いには河川名だけを繰り返す（情報名は中ほどの札に出す）
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 10, 15],
      'symbol-spacing': 280,
      'text-max-angle': 40,
      'symbol-sort-key': ['-', 0, ['get', 'level']],
    },
    paint: { 'text-color': INK, 'text-halo-color': levelColor, 'text-halo-width': 3 },
  });
  // 河川の中ほどに、災害アイコンと「河川名・情報名」の札を必ず 1 つ出す（川沿いの文字は線の形によって出ないことがあるため）
  map.addSource('river-points', { type: 'geojson', data: EMPTY });
  map.addLayer({
    id: 'river-point-label',
    type: 'symbol',
    source: 'river-points',
    layout: {
      'icon-image': ['get', 'icon'],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.55, 8, 0.75, 11, 0.9],
      'icon-anchor': 'bottom',
      'icon-allow-overlap': true,
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'text-line-height': 1.15,
      'text-anchor': 'top',
      'text-offset': [0, 0.3],
      'text-max-width': 20,
      'symbol-sort-key': ['-', 0, ['get', 'level']],
      // 河川の札は区域の札より優先して必ず出す
      'text-allow-overlap': true,
    },
    paint: { 'text-color': INK, 'text-halo-color': levelColor, 'text-halo-width': 3 },
  });
}

// --- 形状データ ---

type WarningAreaFeature = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { code: string; name: string }>;
type RiverFeature = GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString, { code: string; name: string }>;

function lazyIndex<F extends GeoJSON.Feature<GeoJSON.Geometry | null, { code: string }>>(url: string) {
  let promise: Promise<Map<string, F>> | null = null;
  return () => {
    promise ??= fetch(url)
      .then((r) => r.json() as Promise<GeoJSON.FeatureCollection>)
      .then((fc) => new Map((fc.features as unknown as F[]).filter((f) => f.geometry).map((f) => [f.properties.code, f])));
    promise.catch(() => (promise = null));
    return promise;
  };
}

/** 市町村等（気象警報等）の区域（scripts/build-warning-areas.sh で生成）。区域名の表示にも使う */
export const loadWarningAreas = lazyIndex<WarningAreaFeature>('/geo/warning-areas.json');
/** 指定河川の線（scripts/build-rivers.sh で生成）。code は国土数値情報の 10 桁の河川コード */
const loadRivers = lazyIndex<RiverFeature>('/geo/rivers.json');

/** 気象庁の 12 桁の河川コード → 河川の線 */
export async function riverFeature(riverCode: string): Promise<RiverFeature | undefined> {
  return (await loadRivers()).get(riverCode.slice(0, 10));
}

/** 「熊本県人吉市」→「人吉市」。都道府県名を除いた区域名 */
export const shortAreaName = (name: string) => name.replace(/^(北海道|東京都|(?:京都|大阪)府|.{2,3}県)/, '') || name;

const lines = (g: RiverFeature['geometry']): GeoJSON.Position[][] => (g.type === 'LineString' ? [g.coordinates] : g.coordinates);

/** 河川の札の位置: 最も長い線の中ほどの頂点 */
function riverMidpoint(g: RiverFeature['geometry']): GeoJSON.Position {
  const line = lines(g).reduce((a, b) => (b.length > a.length ? b : a));
  return line[Math.floor(line.length / 2)]!;
}

export type Bounds = [[number, number], [number, number]];

function extend(bounds: Bounds | null, points: GeoJSON.Position[]): Bounds | null {
  for (const [lng, lat] of points) {
    if (!bounds) bounds = [[lng!, lat!], [lng!, lat!]];
    else {
      bounds[0][0] = Math.min(bounds[0][0], lng!);
      bounds[0][1] = Math.min(bounds[0][1], lat!);
      bounds[1][0] = Math.max(bounds[1][0], lng!);
      bounds[1][1] = Math.max(bounds[1][1], lat!);
    }
  }
  return bounds;
}

/** 区域を塗る段階の下限（注意報は全国で常に多く出ているので塗らない） */
const MIN_FILL_LEVEL = 3;

/** 区域の警報を描く */
/** 区域の警報を描き、斜線を引いた区域の範囲を返す（なければ null） */
export async function updateWarningAreas(map: maplibregl.Map, areas: AreaWarning[]): Promise<Bounds | null> {
  const fill = map.getSource<maplibregl.GeoJSONSource>('warning-areas');
  const labels = map.getSource<maplibregl.GeoJSONSource>('warning-area-labels');
  if (!fill || !labels) return null;
  // 斜線とアイコンは警報以上の区域だけ
  const targets = areas.filter((a) => maxWarningLevel(a.kinds) >= MIN_FILL_LEVEL);
  if (targets.length === 0) {
    fill.setData(EMPTY);
    labels.setData(EMPTY);
    return null;
  }
  const index = await loadWarningAreas();
  const matched = targets.flatMap((a) => {
    const feature = index.get(a.code);
    // 区域の色は、最も重い種類の系統（同じ段階なら土砂災害などを優先。大雪ならローズ系）
    const palette = paletteOf(dominantKind(a.kinds)!.elem);
    return feature ? [{ area: a, feature, level: maxWarningLevel(a.kinds) as WarningLevel, palette }] : [];
  });
  fill.setData({
    type: 'FeatureCollection',
    features: matched.map(({ feature, level, palette }) => ({ ...feature, properties: { ...feature.properties, level, palette } })),
  });
  labels.setData({
    type: 'FeatureCollection',
    features: matched.flatMap(({ area, feature, level, palette }) => {
      // アイコンは、絵柄のある種類のうち最も段階の高いもの（同じ段階なら土砂災害などを優先）
      // 注意報の種類にはアイコンを付けない（例: 大雨警報＋波浪注意報の区域は大雨のアイコン）
      const iconKind = pickIconKind(area.kinds.filter((k) => k.level >= MIN_FILL_LEVEL));
      // 危険警報以上の区域だけ、区域名と種類を札にする（警報まで出すと文字で地図が埋まる）
      const top = area.kinds.filter((k) => k.level >= 4);
      // 「レベル４土砂災害危険警報」→「L4土砂」
      const kinds = top.map((k) => `L${k.level}${k.name.replace(/^レベル.|危険警報$|特別警報$/g, '').replace('土砂災害', '土砂')}`).join('・');
      if (!iconKind && top.length === 0) return [];
      return [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: labelPoint(feature.geometry) },
          properties: {
            level,
            palette,
            icon: iconKind ? hazardIconId(iconKind.elem, iconKind.level) : '',
            label: top.length ? `${shortAreaName(feature.properties.name)}\n${kinds}` : '',
          },
        } satisfies GeoJSON.Feature,
      ];
    }),
  });
  return matched.reduce<Bounds | null>((b, { feature }) => extend(b, (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates).flatMap((p) => p[0] ?? [])), null);
}

/** 氾濫の情報が出ている河川を描き、描いた範囲を返す（描くものがなければ null） */
export async function updateRivers(map: maplibregl.Map, rivers: RiverFlood[]): Promise<Bounds | null> {
  const src = map.getSource<maplibregl.GeoJSONSource>('rivers-active');
  const points = map.getSource<maplibregl.GeoJSONSource>('river-points');
  if (!src || !points) return null;
  if (rivers.length === 0) {
    src.setData(EMPTY);
    points.setData(EMPTY);
    return null;
  }
  // 区間を分けて発表される河川は同じ線になるので、高い段階を採る
  const byGeometry = new Map<string, { river: RiverFlood; feature: RiverFeature }>();
  for (const river of rivers) {
    const feature = await riverFeature(river.riverCode);
    if (!feature) continue;
    const cur = byGeometry.get(feature.properties.code);
    if (!cur || river.level > cur.river.level) byGeometry.set(feature.properties.code, { river, feature });
  }
  const list = [...byGeometry.values()];
  src.setData({
    type: 'FeatureCollection',
    features: list.map(({ river, feature }) => ({ ...feature, properties: { ...feature.properties, name: river.riverName, level: river.level } })),
  });
  points.setData({
    type: 'FeatureCollection',
    features: list.map(({ river, feature }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: riverMidpoint(feature.geometry) },
      properties: { level: river.level, icon: hazardIconId('flood', river.level), label: `${river.riverName}\n${river.name.normalize('NFKC')}` },
    })),
  });
  return list.reduce<Bounds | null>((b, { feature }) => extend(b, lines(feature.geometry).flat()), null);
}

/** 危険警報以上の河川を点滅させる（1 コマ分） */
export function animateRivers(map: maplibregl.Map, now: number) {
  const phase = (now % 1200) / 1200;
  const on = 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(2 * Math.PI * phase));
  map.setPaintProperty('river-line', 'line-opacity', ['case', ['>=', ['get', 'level'], 4], on, 1]);
  map.setPaintProperty('river-glow', 'line-opacity', ['case', ['>=', ['get', 'level'], 4], 0.15 + 0.4 * on, 0.35]);
}
