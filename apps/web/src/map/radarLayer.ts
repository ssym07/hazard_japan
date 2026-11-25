// 雨雲レーダー（気象庁）のタイルを地図に重ねる。2 種類のデータをつないで、過去 12 時間〜12 時間先までを 1 本の時間軸にする。
//   雨雲の動き（高解像度降水ナウキャスト）: 過去 3 時間〜1 時間先、5 分ごと。降水強度（その瞬間の雨の強さ mm/h）
//     時刻の一覧: https://www.jma.go.jp/bosai/jmatile/data/nowc/targetTimes_N1.json（実況）・targetTimes_N2.json（予報）
//     タイル:     https://www.jma.go.jp/bosai/jmatile/data/nowc/{basetime}/none/{validtime}/surf/hrpns/{z}/{x}/{y}.png
//   今後の雨（降水短時間予報）: 1 時間先〜15 時間先、1 時間ごと。1 時間雨量（前 1 時間に降る量 mm）
//     過去 12 時間分の解析雨量（30 分ごと・前 1 時間に降った量）も同じ一覧に載る。雨雲の動きの実況より前（3〜12 時間前）に使う
//     時刻の一覧: https://www.jma.go.jp/bosai/jmatile/data/rasrf/targetTimes.json
//     タイル:     https://www.jma.go.jp/bosai/jmatile/data/rasrf/{basetime}/none/{validtime}/surf/rasrf/{z}/{x}/{y}.png
//     予報は 30 分ごとの基準時刻（:00・:30）から 15 時間先まで出る。一覧に載る 10 分ごとの速報版の基準時刻はタイルがない（404）
//   雪（解析降雪量・降雪量予報）: 過去 24 時間〜6 時間先、1 時間ごと。1 時間降雪量（前 1 時間に降った雪の量 cm）
//     時刻の一覧: https://www.jma.go.jp/bosai/jmatile/data/snow/targetTimes.json
//     タイル:     https://www.jma.go.jp/bosai/jmatile/data/snow/{basetime}/none/{validtime}/surf/snowf01h/{z}/{x}/{y}.png
//     雨雲の動き・今後の雨は雨か雪かを区別しないので、同じ時間帯に雪が降った場所へこのタイルをローズ色に塗り替えて重ね、
//     雪の降っている所が分かるようにする（雪のデータは 6 時間先までなので、それより先のコマは雨と雪の区別なし）
// 非公式の内部 API のため、構造が変わる可能性がある。CORS は許可されているのでブラウザから直接読む。
//
// コマ送りでちらつかないよう、コマ（時刻）ごとに別のレイヤーを作って不透明度だけを切り替える。
// 一度表示したコマのタイルは残るので、2 周目からはなめらかに再生できる。

import maplibregl from 'maplibre-gl';
import { SNOW_COLOR } from './hazardIcons';

const ROOT = 'https://www.jma.go.jp/bosai/jmatile/data';

/** nowcast: 雨雲の動き（5 分ごと・降水強度）、rasrf: 今後の雨（1 時間ごと・1 時間雨量） */
export type RadarKind = 'nowcast' | 'rasrf';

/** 雪（1 時間降雪量）のコマ */
export interface SnowFrame {
  basetime: string;
  validtime: string;
}

export interface RadarFrame {
  kind: RadarKind;
  /** このコマの時間帯に重ねる雪のコマ（雪のデータがない時刻は undefined） */
  snow?: SnowFrame;
  /** 基準時刻（UTC "YYYYMMDDhhmmss"） */
  basetime: string;
  /** 対象時刻（UTC "YYYYMMDDhhmmss"） */
  validtime: string;
  /** 予報のコマなら true */
  forecast: boolean;
}

/** 雨雲の動きの実況を何コマ使うか（5 分ごと）: 3 時間（一覧にある実況すべて） */
const PAST_FRAMES = 37;
/** 最新の実況から何時間前までさかのぼるか（3 時間より前は解析雨量） */
const PAST_HOURS = 12;
/** 最新の実況から何時間先までの予報を出すか（気象庁の予報は 15 時間先まであるが、12 時間で切る） */
const FUTURE_HOURS = 12;

interface RawTime {
  basetime: string;
  validtime: string;
  elements?: string[];
}

const getTimes = (path: string) =>
  fetch(`${ROOT}/${path}`, { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json() as Promise<RawTime[]>;
  });

/** "20261124150500"（UTC）→ Date */
export function frameDate(t: string): Date {
  return new Date(Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(8, 10), +t.slice(10, 12)));
}

/** Date → "20261124150500"（UTC） */
const toStamp = (d: Date) => d.toISOString().replace(/[-:T]/g, '').slice(0, 14);

/**
 * 今後の雨のコマ。解析（basetime = validtime、30 分ごと）のうち before より前、from 以後のものと、
 * 最新の解析（:00・:30）を基準時刻にした予報（1 時間ごと）のうち after より後、until 以前のもの。取得できなければ空
 */
async function loadRasrfFrames(range: { from: string; before: string; after: string; until: string }): Promise<{ past: RadarFrame[]; future: RadarFrame[] }> {
  const times = await getTimes('rasrf/targetTimes.json');
  // 10 分ごとの速報版の基準時刻はタイルがないので、:00・:30 の解析だけを使う
  const analyses = times
    .filter((t) => t.basetime === t.validtime && t.elements?.includes('rasrf') && /[03]000$/.test(t.basetime))
    .map((t) => t.basetime)
    .sort();
  const past: RadarFrame[] = analyses
    .filter((t) => t >= range.from && t < range.before)
    .map((t) => ({ kind: 'rasrf', basetime: t, validtime: t, forecast: false }));
  const base = analyses.at(-1);
  const future: RadarFrame[] = [];
  if (base) {
    const start = frameDate(base).getTime();
    for (let h = 1; h <= 15; h++) {
      const validtime = toStamp(new Date(start + h * 3600_000));
      if (validtime > range.after && validtime <= range.until) future.push({ kind: 'rasrf', basetime: base, validtime, forecast: true });
    }
  }
  return { past, future };
}

/**
 * 過去 12 時間〜12 時間先のコマを古い順に返す。
 *   12〜3 時間前: 解析雨量（30 分ごと）／ 3 時間前〜1 時間先: 雨雲の動き（5 分ごと）／ 1〜12 時間先: 今後の雨（1 時間ごと）
 */
export async function loadRadarFrames(): Promise<RadarFrame[]> {
  const [past, future] = await Promise.all([getTimes('nowc/targetTimes_N1.json'), getTimes('nowc/targetTimes_N2.json')]);
  const usable = (t: RawTime) => !t.elements || t.elements.includes('hrpns');
  const pastFrames: RadarFrame[] = past
    .filter(usable)
    .sort((a, b) => a.validtime.localeCompare(b.validtime))
    .slice(-PAST_FRAMES)
    .map((t) => ({ kind: 'nowcast', basetime: t.basetime, validtime: t.validtime, forecast: false }));
  const latest = pastFrames.at(-1)?.validtime ?? '';
  const nowcastFuture: RadarFrame[] = future
    .filter((t) => usable(t) && t.validtime > latest)
    .sort((a, b) => a.validtime.localeCompare(b.validtime))
    .map((t) => ({ kind: 'nowcast', basetime: t.basetime, validtime: t.validtime, forecast: true }));
  if (!latest) return [...pastFrames, ...nowcastFuture];
  const latestMs = frameDate(latest).getTime();
  // 今後の雨は取れなくても、雨雲の動きだけで表示する
  const [rasrf, snow] = await Promise.all([
    loadRasrfFrames({
      from: toStamp(new Date(latestMs - PAST_HOURS * 3600_000)),
      before: pastFrames[0]!.validtime,
      after: nowcastFuture.at(-1)?.validtime ?? latest,
      until: toStamp(new Date(latestMs + FUTURE_HOURS * 3600_000)),
    }).catch(() => ({ past: [], future: [] })),
    // 雪のデータが取れなくても、雨雲だけで表示する
    loadSnowFrames().catch(() => []),
  ]);
  const frames = [...rasrf.past, ...pastFrames, ...nowcastFuture, ...rasrf.future];
  return frames.map((f) => ({ ...f, snow: snowFor(snow, f.validtime) }));
}

/** 雪（1 時間降雪量）のコマの一覧。同じ時刻の解析と予報があれば解析を使う */
async function loadSnowFrames(): Promise<SnowFrame[]> {
  const times = await getTimes('snow/targetTimes.json');
  const byTime = new Map<string, SnowFrame>();
  for (const t of times) {
    if (!t.elements?.includes('snowf01h')) continue;
    const cur = byTime.get(t.validtime);
    const analysis = t.basetime === t.validtime;
    if (!cur || analysis) byTime.set(t.validtime, { basetime: t.basetime, validtime: t.validtime });
  }
  return [...byTime.values()].sort((a, b) => a.validtime.localeCompare(b.validtime));
}

/**
 * 時刻 validtime の雨雲に重ねる雪のコマ。1 時間降雪量は「その時刻までの 1 時間」の量なので、
 * validtime 以後で最も近い（1 時間以内の）雪のコマを使う
 */
function snowFor(snow: SnowFrame[], validtime: string): SnowFrame | undefined {
  const t = frameDate(validtime).getTime();
  return snow.find((s) => {
    const st = frameDate(s.validtime).getTime();
    return st >= t && st - t < 3600_000;
  });
}

const PREFIX = 'radar-';
const frameId = (f: RadarFrame) => `${PREFIX}${f.kind}-${f.basetime}-${f.validtime}`;
const SNOW_PREFIX = 'snowfall-';
const snowId = (s: SnowFrame) => `${SNOW_PREFIX}${s.basetime}-${s.validtime}`;
/** 雪のレイヤーの不透明度（雨雲の上に重ねて、雪の所をはっきりローズ色にする） */
const SNOW_OPACITY = 0.85;

// --- 雪のタイルをローズ色に塗り替える ---

/** 気象庁の配色の 8 段階（弱い順）。雪のタイルもこの配色 */
const JMA_STEPS = ['#f2f2ff', '#a0d2ff', '#218cff', '#0041ff', '#faf500', '#ff9900', '#ff2800', '#b40068'];
/** 置き換え先のローズの 8 段階（弱い順）。大雪の警報と同じローズ系 */
export const SNOW_STEPS = [SNOW_COLOR[2], '#fecdd3', SNOW_COLOR[3], SNOW_COLOR[4], SNOW_COLOR[5], '#e11d48', '#be123c', '#881337'];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const FROM = JMA_STEPS.map(rgb);
const TO = SNOW_STEPS.map(rgb);

/** 気象庁の配色の色を、いちばん近い段階のローズ色に置き換える */
function recolor(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    let best = 0;
    let bestD = Infinity;
    for (let k = 0; k < FROM.length; k++) {
      const [r, g, b] = FROM[k]!;
      const d = (data[i]! - r) ** 2 + (data[i + 1]! - g) ** 2 + (data[i + 2]! - b) ** 2;
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    const [r, g, b] = TO[best]!;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
}

/** jmasnow://… のタイルは、https で取得してローズ色に塗り替えてから地図に渡す */
maplibregl.addProtocol('jmasnow', async (params, abort) => {
  const res = await fetch(params.url.replace(/^jmasnow:\/\//, 'https://'), { signal: abort.signal });
  if (!res.ok) throw new Error(`${res.status}`);
  const bitmap = await createImageBitmap(await res.blob());
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  const image = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  recolor(image.data);
  ctx.putImageData(image, 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return { data: await blob.arrayBuffer() };
});

/** 表示中のコマの不透明度 */
const OPACITY = 0.7;

/** レーダーのレイヤーを置く位置: 気象警報の斜線より下（背景地図のすぐ上） */
const BEFORE = 'warning-area-fill';

/**
 * 雨雲が入っているタイルのズーム。気象庁は偶数のズーム（4・6・8・10）にしか雨雲を載せておらず、
 * 奇数のズーム（5・7・9）や 3 以下のタイルは空の画像になる。
 * MapLibre は 256px のタイルを「地図のズーム + 1 を四捨五入したズーム」で読むので、1 つのソースのままだと
 * 地図のズームが 3.5〜4.5・5.5〜6.5・7.5〜8.5 のとき（全国表示の縮尺もここに入る）に奇数ズームの空のタイルを読み、雲が消える。
 * そこで偶数ズームごとに別のソースを作り、地図の縮尺に応じて表示するものを切り替える。
 */
const TILE_ZOOMS = [4, 6, 8, 10] as const;

/** 雨雲を表示できる最小の地図のズーム（ズーム 4 のタイルが読まれるのは地図のズーム 2.5 以上。余裕をみて 3） */
export const RADAR_MIN_MAP_ZOOM = 3;

/**
 * ズーム z のタイルを表示する地図のズームの範囲 [minzoom, maxzoom)。
 * 256px のタイルは round(地図のズーム + 1) のズームが読まれるので、それが z 以上になる所（地図のズーム ≥ z − 1.5）から、
 * 次の偶数ズームに切り替わる所まで。その範囲で round(...) が z を超える分は、z のタイルを引き伸ばして表示する。
 * finer = 1 のときは 1 段細かいタイルを使う（タイルを 128px として扱うと round(地図のズーム + 2) のズームが読まれる）
 */
function zoomRange(z: (typeof TILE_ZOOMS)[number], finer = 0): { minzoom: number; maxzoom: number } {
  return { minzoom: z === 4 ? 0 : z - 1.5 - finer, maxzoom: z === 10 ? 24 : z + 0.5 - finer };
}

/** コマを切り替えるときのフェードの時間（前のコマが薄れて消え、次のコマが浮かび上がる） */
const FADE_MS = 250;
/** 次のコマのタイルの読み込みを待つ上限。これを過ぎたら読み込み途中でも切り替える */
const LOAD_WAIT_MS = 1500;

/** コマのソースとレイヤーを作る（不透明度 0 で作るので、先読みにも使える） */
function ensureFrame(map: maplibregl.Map, frame: RadarFrame) {
  const id = frameId(frame);
  for (const z of TILE_ZOOMS) {
    const zid = `${id}-z${z}`;
    if (map.getSource(zid)) continue;
    map.addSource(zid, {
      type: 'raster',
      tiles: [
        frame.kind === 'nowcast'
          ? `${ROOT}/nowc/${frame.basetime}/none/${frame.validtime}/surf/hrpns/{z}/{x}/{y}.png`
          : `${ROOT}/rasrf/${frame.basetime}/none/${frame.validtime}/surf/rasrf/{z}/{x}/{y}.png`,
      ],
      tileSize: 256,
      // このソースはズーム z のタイルだけを使う（拡大したときは z のタイルを引き伸ばす）
      minzoom: z,
      maxzoom: z,
      attribution: '雨雲: 気象庁',
    });
    map.addLayer(
      {
        id: zid,
        type: 'raster',
        source: zid,
        ...zoomRange(z),
        paint: {
          'raster-opacity': 0,
          'raster-opacity-transition': { duration: FADE_MS },
          // 読み込んだタイルも、ぱっと出さずに浮かび上がらせる
          'raster-fade-duration': FADE_MS,
          'raster-resampling': 'nearest',
        },
      },
      map.getLayer(BEFORE) ? BEFORE : undefined,
    );
  }
  if (frame.snow) ensureSnow(map, frame.snow);
}

/** 雪のコマのソースとレイヤーを作る（雨雲の各コマより上、気象警報より下）。同じ時間帯の雨雲のコマで共用する */
function ensureSnow(map: maplibregl.Map, snow: SnowFrame) {
  const id = snowId(snow);
  for (const z of TILE_ZOOMS) {
    const zid = `${id}-z${z}`;
    if (map.getSource(zid)) continue;
    map.addSource(zid, {
      type: 'raster',
      tiles: [`jmasnow://www.jma.go.jp/bosai/jmatile/data/snow/${snow.basetime}/none/${snow.validtime}/surf/snowf01h/{z}/{x}/{y}.png`],
      // 雪のデータは約 5km 四方の格子。256px のままだと全国表示でズーム 4（1 画素 約 8km）の粗い画像になるので、
      // 128px として扱って 1 段細かいズームの画像（全国表示でズーム 6、1 画素 約 2km）を読ませる
      tileSize: 128,
      minzoom: z,
      maxzoom: z,
      attribution: '雪: 気象庁',
    });
    map.addLayer(
      {
        id: zid,
        type: 'raster',
        source: zid,
        ...zoomRange(z, 1),
        paint: {
          'raster-opacity': 0,
          'raster-opacity-transition': { duration: FADE_MS },
          'raster-fade-duration': FADE_MS,
          // 格子の角が目立たないよう、なめらかに補間する
          'raster-resampling': 'linear',
        },
      },
      map.getLayer(BEFORE) ? BEFORE : undefined,
    );
  }
}

/** コマのタイルを読み込み終えたか（ソースが消えていたら true 扱い） */
function frameLoaded(map: maplibregl.Map, frame: RadarFrame): boolean {
  const ids = [frameId(frame), ...(frame.snow ? [snowId(frame.snow)] : [])];
  return ids.every((id) =>
    TILE_ZOOMS.every((z) => {
      try {
        return map.isSourceLoaded(`${id}-z${z}`);
      } catch {
        return true;
      }
    }),
  );
}

/** id のコマ（と、その時間帯の雪 sid）だけを見せる（前のコマはフェードアウト、id のコマはフェードイン） */
function reveal(map: maplibregl.Map, id: string, sid: string | undefined) {
  for (const layer of map.getStyle().layers) {
    const owner = layer.id.replace(/-z\d+$/, '');
    if (layer.id.startsWith(PREFIX)) map.setPaintProperty(layer.id, 'raster-opacity', owner === id ? OPACITY : 0);
    else if (layer.id.startsWith(SNOW_PREFIX)) map.setPaintProperty(layer.id, 'raster-opacity', owner === sid ? SNOW_OPACITY : 0);
  }
}

/** 地図ごとの「次に見せるコマ」。読み込みを待っている間に別のコマが選ばれたら、古い方は見せない */
const pending = new WeakMap<maplibregl.Map, string>();

/**
 * frame のコマを表示する。
 * 点滅しないよう、frame のタイルを読み込み終えるまでは今のコマを出したままにし、読み込んだらフェードで切り替える。
 * preload のコマは先に作って読み込みを始めておく（再生中の次のコマ）。
 * keep に含まれないコマ（時刻が古くなったもの）のレイヤーは消す
 */
export function showRadarFrame(map: maplibregl.Map, frame: RadarFrame, keep: RadarFrame[], preload: RadarFrame[] = []) {
  const keepIds = new Set([...keep.map(frameId), ...keep.flatMap((f) => (f.snow ? [snowId(f.snow)] : []))]);
  for (const layer of map.getStyle().layers) {
    if ((layer.id.startsWith(PREFIX) || layer.id.startsWith(SNOW_PREFIX)) && !keepIds.has(layer.id.replace(/-z\d+$/, ''))) {
      map.removeLayer(layer.id);
      map.removeSource(layer.id);
    }
  }
  ensureFrame(map, frame);
  for (const f of preload) ensureFrame(map, f);

  const id = frameId(frame);
  const sid = frame.snow && snowId(frame.snow);
  pending.set(map, id);
  const show = () => {
    if (pending.get(map) === id && map.getStyle()) reveal(map, id, sid);
  };
  if (frameLoaded(map, frame)) {
    show();
    return;
  }
  const onData = () => {
    if (pending.get(map) !== id) return done();
    if (frameLoaded(map, frame)) {
      done();
      show();
    }
  };
  const timer = setTimeout(() => {
    done();
    show();
  }, LOAD_WAIT_MS);
  function done() {
    clearTimeout(timer);
    map.off('sourcedata', onData);
  }
  map.on('sourcedata', onData);
}

/** レーダーのレイヤーをすべて消す */
export function clearRadar(map: maplibregl.Map) {
  pending.delete(map);
  for (const layer of map.getStyle()?.layers ?? []) {
    if (!layer.id.startsWith(PREFIX) && !layer.id.startsWith(SNOW_PREFIX)) continue;
    map.removeLayer(layer.id);
    map.removeSource(layer.id);
  }
}

/** 降水強度の凡例（気象庁の配色）。[mm/h の下限, 色] */
export const RADAR_LEGEND: [number, string][] = [
  [1, '#a0d2ff'],
  [5, '#218cff'],
  [10, '#0041ff'],
  [20, '#faf500'],
  [30, '#ff9900'],
  [50, '#ff2800'],
  [80, '#b40068'],
];
