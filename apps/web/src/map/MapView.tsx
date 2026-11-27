import { INTENSITY_COLOR, type AreaIntensity, type EewEvent, type Intensity, type LatLng, type QuakeEvent, type TsunamiEvent } from '@hazard/shared';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import type { Camera } from '../components/CameraPanel';
import { RadarControl } from '../components/RadarControl';
import type { RadarState } from '../hooks/useRadar';
import type { WeatherWarnings } from '../stores/events';
import { addEewLayers, updateEewAreas, waveFeatures } from './eewLayers';
import { addQuakeAreaLayers, updateQuakeAreas } from './quakeAreaLayers';
import { loadDarkStyle, MAP_ATTRIBUTION } from './styles';
import { addTsunamiLabelLayer, addTsunamiLayers, animateTsunami, clearTsunamiRipples, updateTsunamiAreas, type TsunamiScene } from './tsunamiLayers';
import { clearRadar, RADAR_MIN_MAP_ZOOM, showRadarFrame } from './radarLayer';
import { addTemperatureLayer, updateTemperatures, type Temperatures } from './temperatureLayer';
import { addCameraHitboxLayer, updateCameraHitboxes } from './cameraHitboxLayer';
import { addRiverLayers, addWarningAreaLayers, addWarningLabelLayers, animateRivers, updateRivers, updateWarningAreas, type Bounds } from './warningLayers';

const INTENSITY_ORDER: Intensity[] = ['1', '2', '3', '4', '5-', '5-?', '5+', '6-', '6+', '7'];
const colorExpr = [
  'match',
  ['get', 'intensity'],
  ...INTENSITY_ORDER.flatMap((i) => [i, INTENSITY_COLOR[i].bg]),
  '#9ca3af',
] as unknown as maplibregl.ExpressionSpecification;

const JAPAN_BOUNDS: [[number, number], [number, number]] = [
  [123, 24],
  [148, 45.5],
];

const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

/** ヘッダーや左右パネルのサイズが変わったときに App から通知されるイベント */
export const LAYOUT_EVENT = 'hazard:layout';

/** パネルから地図の表示範囲を指定する（河川・区域を「地図で見る」） */
const FIT_EVENT = 'hazard:fit-bounds';
export function fitMapTo(bounds: Bounds, maxZoom = 9) {
  window.dispatchEvent(new CustomEvent(FIT_EVENT, { detail: { bounds, maxZoom } }));
}

function headerHeight() {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 0;
}

/** 地図に重なるヘッダー・左右パネルの分だけ地図の中心をずらす */
function panelPadding(): maplibregl.PaddingOptions {
  const lg = isDesktop();
  const top = headerHeight();
  // スマホではヘッダーと最新の地震の窓（約 60px）が地図の上端に重なる。
  // 左の列（震度のブロック）を非表示にしても余白は変えない（切り替えるたびに地図が動かないように）
  return lg ? { left: 310, right: 360, top: top + 16, bottom: 80 } : { left: 8, right: 8, top: top + 72, bottom: 24 };
}

interface Props {
  quakes: QuakeEvent[];
  eews: EewEvent[];
  selectedKey: string | null;
  onSelect: (eventKey: string) => void;
  cameras: Camera[];
  activeCameraId: string | undefined;
  onCameraSelect: (id: string) => void;
  /** 選択中（なければ最新）の地震の地域別震度 */
  quakeAreas: AreaIntensity[];
  /** true なら緊急地震速報の予想震度より、地震情報の観測震度を優先して塗る */
  preferObserved: boolean;
  tsunami: TsunamiEvent | null;
  /** 津波の波紋の中心（津波の原因となった地震の震源） */
  tsunamiOrigin: LatLng | null;
  /** 気象警報・河川の氾濫の情報 */
  weather: WeatherWarnings | null;
  /** 各地の気温（表示しないときは null） */
  temperatures: Temperatures | null;
  /** 雨雲レーダーの状態（ON/OFF はヘッダーで切り替える） */
  radar: RadarState;
}

function quakeFeatures(quakes: QuakeEvent[], selectedKey: string | null): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: quakes.flatMap((q, idx) =>
      q.hypocenter
        ? [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [q.hypocenter.position.lng, q.hypocenter.position.lat] },
              properties: {
                eventKey: q.eventKey,
                intensity: q.maxIntensity ?? '',
                magnitude: q.hypocenter.magnitude ?? 3,
                latest: idx === 0,
                selected: q.eventKey === selectedKey,
                // 新しいものほど手前に描画
                order: -idx,
              },
            } satisfies GeoJSON.Feature,
          ]
        : [],
    ),
  };
}

/** スタイル読み込みのたびに震源レイヤーを追加し直す */
function addOverlays(map: maplibregl.Map) {
  // 下から 気象警報の区域 → 地震の塗り分け → 津波 → 氾濫した河川 → 緊急地震速報 の順に重ねる
  addWarningAreaLayers(map);
  addQuakeAreaLayers(map);
  addTsunamiLayers(map);
  addRiverLayers(map);
  addEewLayers(map);
  // 気温の数字は震源の丸より下に置く（地震の情報を隠さないように）
  addTemperatureLayer(map);
  // 気温の数字がライブカメラの目印（HTML で地図の上に重なる）の下に隠れないよう、目印の範囲をよけさせる
  addCameraHitboxLayer(map);
  map.addSource('quakes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'quake-halo',
    type: 'circle',
    source: 'quakes',
    filter: ['any', ['get', 'latest'], ['get', 'selected']],
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['get', 'magnitude'], 2, 10, 7, 30],
      'circle-color': 'transparent',
      'circle-stroke-color': '#ef4444',
      'circle-stroke-width': 2.5,
    },
  });
  map.addLayer({
    id: 'quake-circles',
    type: 'circle',
    source: 'quakes',
    layout: { 'circle-sort-key': ['get', 'order'] },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['get', 'magnitude'], 2, 4, 7, 20],
      'circle-color': colorExpr,
      'circle-opacity': 0.9,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 1.5,
    },
  });
  // 中心点を打って「震源（照準）」として読めるようにし、カメラの四角いピンと区別する
  map.addLayer({
    id: 'quake-center',
    type: 'circle',
    source: 'quakes',
    layout: { 'circle-sort-key': ['get', 'order'] },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['get', 'magnitude'], 2, 1.2, 7, 3],
      'circle-color': '#0f172a',
    },
  });
  addWarningLabelLayers(map);
  addTsunamiLabelLayer(map);
}

const CAMERA_ICON =
  '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M4 6h11a2 2 0 0 1 2 2v1.5l3.4-2.3A1 1 0 0 1 22 8v8a1 1 0 0 1-1.6.8L17 14.5V16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/></svg>';

export function MapView({ quakes, eews, selectedKey, onSelect, cameras, activeCameraId, onCameraSelect, quakeAreas, preferObserved, tsunami, tsunamiOrigin, weather, temperatures, radar }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const eewMarkers = useRef<maplibregl.Marker[]>([]);
  const cameraMarkers = useRef(new Map<string, HTMLButtonElement>());
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onCameraSelectRef = useRef(onCameraSelect);
  onCameraSelectRef.current = onCameraSelect;
  // スタイルを読み込むたびに増える。追加し直したレイヤーへデータを入れ直すため、各 effect の依存に使う
  const [styleVersion, setStyleVersion] = useState(0);
  const ready = styleVersion > 0;
  // 読み込み完了時の全国表示が済んだか。済む前に移動しても全国表示で上書きされるため、移動はその後に回す
  const initialFitDone = useRef(false);
  const afterInitialFit = (map: maplibregl.Map, move: () => void) => {
    if (initialFitDone.current) move();
    else map.once('load', move);
  };

  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      style: { version: 8, sources: {}, layers: [] },
      center: [137, 37],
      zoom: 4,
      maxBounds: [
        [100, 10],
        [170, 58],
      ],
      attributionControl: false,
      // スマホでは地図が画面のほぼ全体を占めるので、1 本指はページのスクロール、2 本指で地図を動かす
      cooperativeGestures: !isDesktop(),
      locale: {
        'CooperativeGesturesHandler.MobileHelpText': '2本指で地図を操作できます',
        'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl + スクロールで地図を拡大・縮小できます',
        'CooperativeGesturesHandler.MacHelpText': '⌘ + スクロールで地図を拡大・縮小できます',
      },
    });
    map.setPadding(panelPadding());
    map.fitBounds(JAPAN_BOUNDS, { animate: false });
    // 初期化時はコンテナの寸法が確定していないことがあるため、読み込み後に合わせ直す
    map.once('load', () => {
      map.resize();
      map.fitBounds(JAPAN_BOUNDS, { animate: false });
      initialFitDone.current = true;
    });
    // ベース地図のスタイルが参照するアイコンのうち、スプライトにないものは空画像で埋める（警告の抑制）
    map.on('styleimagemissing', (e) => {
      if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
    });
    map.on('style.load', () => {
      addOverlays(map);
      setStyleVersion((v) => v + 1);
    });
    // レイヤー指定のイベントはスタイルを切り替えても残るので、ここで 1 回だけ登録する
    map.on('click', 'quake-circles', (e) => {
      const key = e.features?.[0]?.properties?.eventKey as string | undefined;
      if (key) onSelectRef.current(key);
    });
    map.on('mouseenter', 'quake-circles', () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', 'quake-circles', () => (map.getCanvas().style.cursor = ''));
    // 広域表示ではカメラを小さな点にして、震源の表示を優先する
    const updateCameraDensity = () => map.getContainer().classList.toggle('cams-compact', map.getZoom() < 5.8);
    map.on('zoom', updateCameraDensity);
    updateCameraDensity();
    const onResize = () => {
      map.setPadding(panelPadding());
      // 画面幅が PC とスマホの境目をまたいだら、2 本指操作を切り替える
      if (isDesktop() === map.cooperativeGestures.isEnabled()) {
        if (isDesktop()) map.cooperativeGestures.disable();
        else map.cooperativeGestures.enable();
      }
    };
    const onFit = (e: Event) => {
      const { bounds, maxZoom } = (e as CustomEvent<{ bounds: Bounds; maxZoom: number }>).detail;
      map.fitBounds(bounds, { maxZoom, speed: 1.4 });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener(LAYOUT_EVENT, onResize);
    window.addEventListener(FIT_EVENT, onFit);
    mapRef.current = map;
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener(LAYOUT_EVENT, onResize);
      window.removeEventListener(FIT_EVENT, onFit);
      mapRef.current = null;
      setStyleVersion(0);
      map.remove();
    };
  }, []);

  // 地図スタイルの読み込み（読み込み完了時の style.load で震源レイヤーを追加する）
  useEffect(() => {
    let cancelled = false;
    loadDarkStyle().then((style) => {
      if (!cancelled) mapRef.current?.setStyle(style);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 震源の更新
  useEffect(() => {
    if (!ready) return;
    mapRef.current?.getSource<GeoJSONSource>('quakes')?.setData(quakeFeatures(quakes, selectedKey));
  }, [styleVersion, quakes, selectedKey]);

  // 選択した地震へ移動
  useEffect(() => {
    const q = quakes.find((x) => x.eventKey === selectedKey);
    if (q?.hypocenter && mapRef.current) {
      mapRef.current.flyTo({ center: [q.hypocenter.position.lng, q.hypocenter.position.lat], zoom: 6.5, speed: 1.4 });
    }
    // quakes の更新では移動しない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  // 地震情報の地域別震度と、緊急地震速報の予想震度の塗り分け。
  // 同じ地震の震度情報が届くまでは予想震度を、届いたら観測震度を塗る（P/S 波の円は引き続き表示）
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const observed = preferObserved || eews.length === 0;
    updateQuakeAreas(map, observed ? quakeAreas : []);
    updateEewAreas(map, observed ? [] : eews);
  }, [styleVersion, eews, quakeAreas, preferObserved]);

  // 新しい緊急地震速報が届いたら震源付近へ寄る（同じ地震の続報では動かさない）
  const seenEew = useRef(new Set<string>());
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    // 発表中の緊急地震速報がある間は、塗り分けが見えるようカメラの目印を薄くする
    map.getContainer().classList.toggle('eew-active', eews.length > 0);
    for (const e of eews) {
      if (seenEew.current.has(e.eventKey) || !e.hypocenter) continue;
      seenEew.current.add(e.eventKey);
      const center: [number, number] = [e.hypocenter.position.lng, e.hypocenter.position.lat];
      afterInitialFit(map, () => map.flyTo({ center, zoom: 6, speed: 1.6 }));
    }
  }, [styleVersion, eews]);

  // 緊急地震速報: P 波・S 波の到達円と、警報地域の点滅（発表中のみアニメーション）
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const src = map.getSource<GeoJSONSource>('eew-waves');
    if (!eews.some((e) => e.hypocenter)) {
      src?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    let raf = 0;
    let last = 0;
    const tick = (ts: number) => {
      raf = requestAnimationFrame(tick);
      if (ts - last < 100) return; // 約 10fps で十分
      last = ts;
      const now = Date.now();
      src?.setData(waveFeatures(eews, now));
      map.setPaintProperty('eew-area-warn', 'line-opacity', 0.55 + 0.45 * Math.sin(now / 250));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [styleVersion, eews]);

  // 津波警報・注意報の区域
  const [tsunamiScene, setTsunamiScene] = useState<TsunamiScene | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    let cancelled = false;
    updateTsunamiAreas(map, tsunami, tsunamiOrigin).then((scene) => {
      if (!cancelled) setTsunamiScene(scene);
    });
    return () => {
      cancelled = true;
    };
  }, [styleVersion, tsunami, tsunamiOrigin]);

  // 新しい津波の発表が届いたら、対象の海岸と震源がすべて見える範囲へ移動する（同じ発表では動かさない）
  const seenTsunami = useRef(new Set<string>());
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !tsunami || !tsunamiScene || seenTsunami.current.has(tsunami.id)) return;
    seenTsunami.current.add(tsunami.id);
    const { bounds } = tsunamiScene;
    afterInitialFit(map, () => map.fitBounds(bounds, { maxZoom: 7, speed: 1.4 }));
    // tsunami が変わると tsunamiScene も作り直されるので、tsunamiScene の更新だけを見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tsunamiScene]);

  // 津波: 海岸線の点滅・震源からの波紋（発表中のみアニメーション）
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (!tsunamiScene) {
      clearTsunamiRipples(map);
      return;
    }
    let raf = 0;
    let last = 0;
    const tick = (ts: number) => {
      raf = requestAnimationFrame(tick);
      if (ts - last < 50) return; // 約 20fps
      last = ts;
      animateTsunami(map, tsunamiScene, tsunamiOrigin, Date.now());
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      clearTsunamiRipples(map);
    };
  }, [styleVersion, tsunamiScene, tsunamiOrigin]);

  // 各地の気温
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    updateTemperatures(map, temperatures);
  }, [styleVersion, temperatures]);

  // 雨雲レーダー（ON の間だけ、表示中のコマのレイヤーを出す）
  const radarFrame = radar.enabled ? radar.frames[radar.index] : undefined;
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (radarFrame) {
      // 再生中は次の 2 コマを先に読み込んでおく（最後まで行ったら最初に戻る）
      const n = radar.frames.length;
      const preload = radar.playing ? [1, 2].map((k) => radar.frames[(radar.index + k) % n]!).filter((f) => f !== radarFrame) : [];
      showRadarFrame(map, radarFrame, radar.frames, preload);
    } else clearRadar(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleVersion, radarFrame, radar.frames]);

  // 雨雲の表示中は、雲が出せない縮尺まで縮小できないようにする（OFF にしたら制限を外す）
  useEffect(() => {
    mapRef.current?.setMinZoom(radar.enabled ? RADAR_MIN_MAP_ZOOM : null);
  }, [radar.enabled]);

  // 気象警報の区域。デモを読み込んだときは、警報の区域が見える範囲へ移動する
  // （実際の警報は全国に散らばっていることが多いので、デモのときだけ動かす）
  const warningAreas = weather?.areas;
  const demoKey = weather?.source === 'demo' ? weather.updatedAt : null;
  const seenDemo = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    let cancelled = false;
    updateWarningAreas(map, warningAreas ?? []).then((bounds) => {
      if (cancelled || !bounds || !demoKey || seenDemo.current === demoKey) return;
      seenDemo.current = demoKey;
      afterInitialFit(map, () => map.fitBounds(bounds, { maxZoom: 9, speed: 1.4 }));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleVersion, warningAreas]);

  // 氾濫の情報が出ている河川。新しく出た（または段階が上がった）警報以上の河川があれば、その河川が見える範囲へ移動する。
  // 緊急地震速報・津波の発表中は、そちらの表示を優先して動かさない
  const rivers = weather?.rivers;
  const seenRivers = useRef(new Map<string, number>());
  const [riversActive, setRiversActive] = useState(false);
  const quakeFocus = eews.length > 0 || !!(tsunami && !tsunami.cancelled);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    let cancelled = false;
    const list = rivers ?? [];
    updateRivers(map, list).then((bounds) => {
      if (cancelled) return;
      setRiversActive(!!bounds);
      const raised = list.filter((r) => r.level >= 3 && r.level > (seenRivers.current.get(r.riverCode) ?? 0));
      seenRivers.current = new Map(list.map((r) => [r.riverCode, r.level]));
      if (!bounds || raised.length === 0 || quakeFocus) return;
      afterInitialFit(map, () => map.fitBounds(bounds, { maxZoom: 9, speed: 1.4 }));
    });
    return () => {
      cancelled = true;
    };
    // quakeFocus の変化だけでは移動しない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleVersion, rivers]);

  // 危険警報以上の河川の点滅
  const riversBlink = riversActive && (rivers ?? []).some((r) => r.level >= 4);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !riversBlink) return;
    let raf = 0;
    let last = 0;
    const tick = (ts: number) => {
      raf = requestAnimationFrame(tick);
      if (ts - last < 66) return; // 約 15fps
      last = ts;
      animateRivers(map, Date.now());
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [styleVersion, riversBlink]);

  // 緊急地震速報の震源（× マーカー）
  useEffect(() => {
    eewMarkers.current.forEach((m) => m.remove());
    eewMarkers.current = [];
    const map = mapRef.current;
    if (!map) return;
    for (const e of eews) {
      if (!e.hypocenter) continue;
      const el = document.createElement('div');
      el.className = 'eew-marker';
      el.textContent = '×';
      eewMarkers.current.push(
        new maplibregl.Marker({ element: el }).setLngLat([e.hypocenter.position.lng, e.hypocenter.position.lat]).addTo(map),
      );
    }
  }, [eews]);

  // ライブカメラの位置（HTML マーカーはスタイル切替の影響を受けない）
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = cameras.map((c) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'camera-marker';
      el.title = `${c.pref} ${c.name}`;
      el.setAttribute('aria-label', `ライブカメラ: ${c.name}`);
      // 外側の要素は MapLibre が transform で位置合わせするため、見た目は内側の要素に持たせる
      el.innerHTML = `<span class="camera-marker__icon">${CAMERA_ICON}</span>`;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onCameraSelectRef.current(c.id);
      });
      cameraMarkers.current.set(c.id, el);
      return new maplibregl.Marker({ element: el }).setLngLat([c.lng, c.lat]).addTo(map);
    });
    return () => {
      markers.forEach((m) => m.remove());
      cameraMarkers.current.clear();
    };
  }, [cameras]);

  useEffect(() => {
    cameraMarkers.current.forEach((el, id) => el.classList.toggle('is-active', id === activeCameraId));
  }, [activeCameraId, cameras]);

  // カメラの目印の「よける範囲」（地図に描く文字が目印の下に隠れないように）
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    updateCameraHitboxes(map, cameras, activeCameraId);
  }, [styleVersion, cameras, activeCameraId]);

  return (
    <div className="relative h-full w-full">
      <div ref={container} className="h-full w-full" />
      {/* 地図操作（拡大・縮小・全国）は PC だけ、左下の端に置く（左の列の下）。
          スマホでは 2 本指で拡大・縮小できるので出さない */}
      <div className="pointer-events-auto absolute bottom-2 left-3 flex items-center gap-1 rounded-full border border-slate-700/60 bg-slate-900/85 p-1 text-xs shadow-lg backdrop-blur max-lg:hidden">
        <button type="button" aria-label="拡大" onClick={() => mapRef.current?.zoomIn()} className="map-btn">
          ＋
        </button>
        <button type="button" aria-label="縮小" onClick={() => mapRef.current?.zoomOut()} className="map-btn">
          －
        </button>
        <button type="button" aria-label="日本全体を表示" onClick={() => mapRef.current?.fitBounds(JAPAN_BOUNDS)} className="map-btn px-2">
          全国
        </button>
      </div>
      {/* 雨雲レーダーの操作と出典は下中央に置く（出典は常に表示する） */}
      <div className="pointer-events-none absolute inset-x-0 bottom-2 flex flex-col items-center gap-1 px-2">
        <RadarControl radar={radar} />
        <p className="pointer-events-auto rounded bg-slate-950/60 px-2 text-[10px] text-slate-300">{MAP_ATTRIBUTION}</p>
      </div>
    </div>
  );
}
