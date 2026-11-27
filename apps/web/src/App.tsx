import type { LatLng, QuakeEvent } from '@hazard/shared';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AlertBanner, collectAlerts, weatherAlerts } from './components/AlertBanner';
import { cameras, useCameraSelection } from './components/CameraPanel';
import { NewsTicker } from './components/NewsTicker';
import { QuakeAlert } from './components/QuakeAlert';
import { QuakeColumn } from './components/QuakeColumn';
import { RightColumn } from './components/RightColumn';
import { StatusBar } from './components/StatusBar';
import { injectDemo, injectHeavySnowDemo, injectSnowDemo, injectWeatherDemo } from './demo';
import { useEventStream } from './hooks/useEventStream';
import { useNow } from './hooks/useNow';
import { useStoredFlag } from './hooks/useStoredFlag';
import { useRadar } from './hooks/useRadar';
import { useTemperatures } from './hooks/useTemperatures';
import { useQuakeAreas } from './hooks/useQuakeAreas';
import { LAYOUT_EVENT, MapView } from './map/MapView';
import { startReplay } from './replay';
import { isEewActive, select, selectWeather, useEvents } from './stores/events';

function findTsunamiQuake(quakes: QuakeEvent[], issuedAt: string): QuakeEvent | undefined {
  const issued = Date.parse(issuedAt);
  const before = quakes.filter((q) => q.hypocenter && Date.parse(q.originTime) <= issued);
  return (
    before.find((q) => q.tsunami === 'warning' || q.tsunami === 'watch') ??
    before.find((q) => issued - Date.parse(q.originTime) <= 3600_000)
  );
}

export function App() {
  useEventStream();
  // ?demo でデモイベントを読み込んだ状態で起動（画面確認用）
  useEffect(() => {
    // ?replay=<シナリオID> で緊急地震速報の訓練リプレイを開始
    const params = new URLSearchParams(location.search);
    // ?demo=rain で大雨（河川の氾濫・土砂災害）、?demo=snow で大雪、?demo=heavy-snow で大雪特別警報のデモ
    if (params.get('demo') === 'rain') injectWeatherDemo();
    else if (params.get('demo') === 'snow') injectSnowDemo();
    else if (params.get('demo') === 'heavy-snow') injectHeavySnowDemo();
    else if (params.has('demo')) injectDemo();
    const replay = params.get('replay');
    if (replay) startReplay(replay);
  }, []);
  const now = useNow(1000);
  const quakes = useEvents((s) => s.quakes);
  const allEews = useEvents((s) => s.eews);
  const tsunami = useEvents((s) => s.tsunami);
  const news = useEvents((s) => s.news);
  const weather = useEvents(selectWeather);
  const conn = useEvents((s) => s.conn);
  const selectedKey = useEvents((s) => s.selectedKey);

  // 発表中かどうかが変わったときだけ配列を作り直す（毎秒作り直すと地図側の描画がやり直しになる）
  const activeKey = allEews
    .filter((e) => isEewActive(e, now))
    .map((e) => `${e.eventKey}:${e.revision}:${e.status}`)
    .join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const eews = useMemo(() => allEews.filter((e) => isEewActive(e, Date.now())), [allEews, activeKey]);
  // 地震・津波の速報（カメラの自動切替や左の列の表示に使う）と、気象の速報を分けておく
  const alerts = collectAlerts(eews, quakes, tsunami, now);
  const bannerAlerts = [...alerts, ...weatherAlerts(weather)];

  // 左の列（緊急地震速報・最新の地震・地震履歴）の表示/非表示。ヘッダーのチェックボックスで切り替える。
  // 非表示にしていても、緊急地震速報の発表中や地震・津波の速報が出ている間は見落とさないよう自動で表示する
  const [quakePanel, setQuakePanel] = useStoredFlag('hazard:quake-panel', true);
  const quakePanelForced = eews.length > 0 || alerts.length > 0;
  const showQuakePanel = quakePanel || quakePanelForced;

  // 各地の気温（アメダス）の表示。ヘッダーのチェックボックスで切り替える（初期値は非表示）
  const [showTemps, setShowTemps] = useStoredFlag('hazard:temps', false);
  const temps = useTemperatures(showTemps);
  // 雨雲レーダー。ON/OFF はヘッダーのチェックボックス、時間バーは地図の下に出す
  const radar = useRadar();
  const demoActive = quakes.some((q) => q.source === 'demo') || allEews.some((e) => e.source === 'demo') || weather?.source === 'demo';

  // カメラ自動切替の基準: 発表中の緊急地震速報 > 速報バナー対象の地震
  const focusEvent = eews[0]?.hypocenter ?? (alerts.length ? quakes[0]?.hypocenter : null);
  const focusLat = focusEvent?.position.lat;
  const focusLng = focusEvent?.position.lng;
  const focus = useMemo<LatLng | null>(
    () => (focusLat != null && focusLng != null ? { lat: focusLat, lng: focusLng } : null),
    [focusLat, focusLng],
  );

  // 津波の波紋の中心: 津波の発表より前の地震のうち、津波ありとされた直近のもの（なければ 1 時間以内の直近の地震）
  const tsunamiQuake = tsunami && !tsunami.cancelled ? findTsunamiQuake(quakes, tsunami.issuedAt) : undefined;
  const tsunamiLat = tsunamiQuake?.hypocenter?.position.lat;
  const tsunamiLng = tsunamiQuake?.hypocenter?.position.lng;
  const tsunamiOrigin = useMemo<LatLng | null>(
    () => (tsunamiLat != null && tsunamiLng != null ? { lat: tsunamiLat, lng: tsunamiLng } : null),
    [tsunamiLat, tsunamiLng],
  );

  const camera = useCameraSelection(focus);
  // 地図の地域別震度は、選択中の地震（なければ最新の地震）を表示する
  const areaQuake = quakes.find((q) => q.eventKey === selectedKey) ?? quakes[0];
  const quakeAreas = useQuakeAreas(areaQuake);
  // 発表中の緊急地震速報と同じ（またはそれより後の）地震の震度情報が届いたら、予想震度より観測震度を優先して塗る
  const preferObserved =
    !!areaQuake && quakeAreas.length > 0 && eews.every((e) => Date.parse(areaQuake.originTime) >= Date.parse(e.originTime) - 60_000);
  const chooseCamera = useCallback(
    (id: string) => {
      camera.choose(id);
      // スマホではカメラが地図の下にあるので、選んだら見える位置までスクロールする
      if (!window.matchMedia('(min-width: 1024px)').matches) {
        document.getElementById('camera-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [camera.choose],
  );

  // ヘッダーは地図の上に半透明で重ねるので、その高さを --header-h として共有する
  const headerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--header-h', `${el.offsetHeight}px`);
      window.dispatchEvent(new Event(LAYOUT_EVENT));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="relative flex h-dvh flex-col bg-slate-950 text-slate-100">
      <div ref={headerRef} className="absolute inset-x-0 top-0 z-20">
        <StatusBar
          conn={conn}
          demoActive={demoActive}
          quakePanel={quakePanel}
          quakePanelForced={quakePanelForced}
          onQuakePanel={setQuakePanel}
          temps={showTemps}
          tempsTime={temps.data?.time ?? null}
          tempsError={temps.error}
          onTemps={setShowTemps}
          radar={radar.enabled}
          onRadar={radar.toggle}
        />
        <AlertBanner alerts={bannerAlerts} />
      </div>

      {/* PC: 地図を全面に敷き、左右のパネルを重ねる
          スマホ: 地図を画面の上端から横幅いっぱいに敷き、ヘッダーと最新の地震の窓を重ねる。
          地図は表示領域のほぼ全体を使い、下端から次のパネルの見出しを少しだけ見せてスクロールできることを示す。
          その下に 津波 → 地震履歴 → カメラ → 波形 を縦に並べる */}
      <main className="relative min-h-0 flex-1 overflow-y-auto max-lg:flex max-lg:flex-col max-lg:gap-2 max-lg:pb-2 lg:overflow-hidden">
        <div className="h-[calc(100%-2.25rem)] min-h-80 shrink-0 overflow-hidden max-lg:order-1 lg:absolute lg:inset-0 lg:h-auto">
          <MapView
            quakes={quakes}
            eews={eews}
            selectedKey={selectedKey}
            onSelect={select}
            cameras={cameras}
            activeCameraId={camera.active?.id}
            onCameraSelect={chooseCamera}
            quakeAreas={quakeAreas}
            preferObserved={preferObserved}
            tsunami={tsunami}
            tsunamiOrigin={tsunamiOrigin}
            weather={weather}
            temperatures={temps.data}
            radar={radar}
          />
        </div>

        <QuakeAlert quakes={quakes} eews={eews} />
        {showQuakePanel && <QuakeColumn quakes={quakes} eews={eews} selectedKey={selectedKey} onSelect={select} alerting={alerts.length > 0} />}

        <RightColumn camera={camera} nearest={focus != null} tsunami={tsunami} weather={weather} />
      </main>

      <footer className="border-t border-slate-800 bg-slate-950">
        <NewsTicker news={news} />
        {/* スマホでは 1 行に省略し、タップで全文を表示する */}
        <p
          onClick={(e) => e.currentTarget.classList.toggle('max-lg:line-clamp-1')}
          className="px-3 pb-1 text-[10px] text-slate-500 max-lg:line-clamp-1"
        >
          出典: 気象庁（P2P地震情報・Wolfx 経由で取得し加工）／ 地図は画面下部に記載 ／ ニュース: Yahoo!・TBS・日テレ・ライブドア・Google ニュース ／ 津波予報区・警報区域: 気象庁 予報区等GISデータ ／ 気象警報・指定河川洪水予報・雨雲の動き・アメダス: 気象庁 ／ 河川: 国土数値情報（河川データ）を加工 ／ 地震波形: EarthScope Consortium（気象庁ほか）／ ライブカメラは各配信元。本画面は公式の警報ではありません。
        </p>
      </footer>
    </div>
  );
}
