// 各地の気温（気象庁アメダス）を地図に数字で出す。
//   観測点の一覧: https://www.jma.go.jp/bosai/amedas/const/amedastable.json（位置・名前・種類）
//   最新の時刻:   https://www.jma.go.jp/bosai/amedas/data/latest_time.txt（10 分ごと）
//   観測値:       https://www.jma.go.jp/bosai/amedas/data/map/{YYYYMMDDhhmm00}.json（全国、temp: [値, 品質]）
// 非公式の内部 API のため、構造が変わる可能性がある。CORS は許可されているのでブラウザから直接読む。

import type maplibregl from 'maplibre-gl';

const ROOT = 'https://www.jma.go.jp/bosai/amedas';

export interface TemperaturePoint {
  code: string;
  name: string;
  lat: number;
  lng: number;
  temp: number;
  /** 気象台など（type A）の主要な観測点。重なる所ではこちらを優先して出す */
  major: boolean;
}

export interface Temperatures {
  /** 観測時刻（"+09:00" 付き ISO 8601） */
  time: string;
  points: TemperaturePoint[];
}

interface RawStation {
  type: string;
  lat: [number, number];
  lon: [number, number];
  kjName: string;
}

let tablePromise: Promise<Record<string, RawStation>> | null = null;

/** 観測点の一覧（初回だけ読み込む） */
function loadTable() {
  tablePromise ??= fetch(`${ROOT}/const/amedastable.json`).then((r) => {
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json() as Promise<Record<string, RawStation>>;
  });
  tablePromise.catch(() => (tablePromise = null));
  return tablePromise;
}

/** 最新の気温を全国分取得する */
export async function loadTemperatures(): Promise<Temperatures> {
  const [table, time] = await Promise.all([
    loadTable(),
    fetch(`${ROOT}/data/latest_time.txt`, { cache: 'no-cache' }).then((r) => r.text()),
  ]);
  // "2026-11-27T20:00:00+09:00" → "20261127200000"
  const stamp = time.trim().slice(0, 19).replace(/[-:T]/g, '');
  const obs = await fetch(`${ROOT}/data/map/${stamp}.json`).then((r) => {
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json() as Promise<Record<string, { temp?: [number | null, number | null] }>>;
  });
  const points: TemperaturePoint[] = [];
  for (const [code, o] of Object.entries(obs)) {
    const temp = o.temp?.[0];
    const st = table[code];
    // 品質が「正常」（0）の値だけを使う
    if (temp == null || o.temp?.[1] !== 0 || !st) continue;
    points.push({
      code,
      name: st.kjName,
      lat: st.lat[0] + st.lat[1] / 60,
      lng: st.lon[0] + st.lon[1] / 60,
      temp,
      major: st.type === 'A',
    });
  }
  return { time: time.trim(), points: limitPerPrefecture(points) };
}

/** 1 地域（都府県、北海道は振興局）あたりの最大の地点数 */
const PER_PREFECTURE = 5;

/** 2 地点の距離（比べるだけなので度のままの近似） */
const dist2 = (a: TemperaturePoint, b: TemperaturePoint) => {
  const dx = (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180);
  const dy = a.lat - b.lat;
  return dx * dx + dy * dy;
};

/**
 * 地域ごとに PER_PREFECTURE 地点までに絞る。観測点の番号の先頭 2 桁が地域で、都府県（31 青森 … 91 沖縄）と、
 * 北海道は振興局（11 宗谷、12 上川 … 24 檜山）に分かれている。
 * 主要な観測点（気象台など）を先に選び、残りは選んだ地点からいちばん遠い地点を順に足して、県内に散らばるようにする
 */
function limitPerPrefecture(points: TemperaturePoint[]): TemperaturePoint[] {
  const groups = new Map<string, TemperaturePoint[]>();
  for (const p of points) {
    const area = p.code.slice(0, 2);
    groups.set(area, [...(groups.get(area) ?? []), p]);
  }
  const result: TemperaturePoint[] = [];
  for (const list of groups.values()) {
    const chosen = list.filter((p) => p.major).slice(0, PER_PREFECTURE);
    const rest = list.filter((p) => !chosen.includes(p));
    if (chosen.length === 0 && rest.length > 0) chosen.push(rest.shift()!);
    while (chosen.length < PER_PREFECTURE && rest.length > 0) {
      let best = 0;
      let bestD = -1;
      rest.forEach((p, i) => {
        const d = Math.min(...chosen.map((c) => dist2(p, c)));
        if (d > bestD) {
          bestD = d;
          best = i;
        }
      });
      chosen.push(rest.splice(best, 1)[0]!);
    }
    result.push(...chosen);
  }
  return result;
}

/**
 * 気温の色（縁取り）。気象庁のアメダスの気温の配色に近い段階
 * [下限 ℃, 色]。下限より低い分は最初の色
 */
const TEMP_STEPS: [number, string][] = [
  [-Infinity, '#002080'],
  [-5, '#0041ff'],
  [0, '#0096ff'],
  [5, '#b9ebff'],
  [10, '#fffff0'],
  [15, '#fff599'],
  [20, '#ffd34d'],
  [25, '#ff9900'],
  [30, '#ff2800'],
  [35, '#b40068'],
];

const stepExpr = (colors: string[]) =>
  ['step', ['get', 'temp'], colors[0], ...TEMP_STEPS.slice(1).flatMap(([t], i) => [t, colors[i + 1]])] as unknown as maplibregl.ExpressionSpecification;

/** 縁取りの色 */
const haloColor = stepExpr(TEMP_STEPS.map(([, c]) => c));
/** 文字の色: 濃い色の縁取りの上は白、淡い色の上は黒 */
const textColor = stepExpr(TEMP_STEPS.map(([t]) => (t < 0 || t >= 30 ? '#ffffff' : '#111827')));

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * 気温のレイヤーを追加する。震源の丸を隠さないよう、その下（before）に置く。
 * すべての観測点を出すと多すぎるので、数字どうしの間隔を縮尺に応じて空けて間引く
 * （全国表示では広め、拡大するほど狭めて多く出す）。重なる所は主要な観測点（気象台など）を優先する
 */
export function addTemperatureLayer(map: maplibregl.Map, before?: string) {
  map.addSource('temperatures', { type: 'geojson', data: EMPTY });
  map.addLayer(
    {
      id: 'temperature-label',
      type: 'symbol',
      source: 'temperatures',
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 8, 13],
        'text-padding': ['interpolate', ['linear'], ['zoom'], 4, 6, 6, 4, 8, 2],
        // ライブカメラの目印などと重なるときは、上下左右の空いている方へずらして出す
        'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'],
        'text-radial-offset': 0.9,
        'symbol-sort-key': ['case', ['get', 'major'], 0, 1],
      },
      paint: { 'text-color': textColor, 'text-halo-color': haloColor, 'text-halo-width': 2.2 },
    },
    before && map.getLayer(before) ? before : undefined,
  );
}

/** 気温を地図に出す（null なら消す） */
export function updateTemperatures(map: maplibregl.Map, data: Temperatures | null) {
  const src = map.getSource<maplibregl.GeoJSONSource>('temperatures');
  if (!src) return;
  if (!data) {
    src.setData(EMPTY);
    return;
  }
  src.setData({
    type: 'FeatureCollection',
    features: data.points.map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: { temp: p.temp, label: `${p.temp.toFixed(1)}°`, major: p.major, name: p.name },
    })),
  });
}
