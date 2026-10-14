import type { LatLng, QuakeEvent } from '@hazard/shared';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AlertBanner, collectAlerts } from './components/AlertBanner';
import { cameras, useCameraSelection } from './components/CameraPanel';
import { NewsTicker } from './components/NewsTicker';
import { QuakeAlert } from './components/QuakeAlert';
import { QuakeColumn } from './components/QuakeColumn';
import { RightColumn } from './components/RightColumn';
import { StatusBar } from './components/StatusBar';
import { injectDemo } from './demo';
import { useEventStream } from './hooks/useEventStream';
import { useNow } from './hooks/useNow';
import { useQuakeAreas } from './hooks/useQuakeAreas';
import { LAYOUT_EVENT, MapView } from './map/MapView';
import { startReplay } from './replay';
import { isEewActive, select, useEvents } from './stores/events';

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
    if (params.has('demo')) injectDemo();
    const replay = params.get('replay');
    if (replay) startReplay(replay);
  }, []);
  const now = useNow(1000);
  const quakes = useEvents((s) => s.quakes);
  const allEews = useEvents((s) => s.eews);
  const tsunami = useEvents((s) => s.tsunami);
  const news = useEvents((s) => s.news);
  const conn = useEvents((s) => s.conn);
  const selectedKey = useEvents((s) => s.selectedKey);

  // 発表中かどうかが変わったときだけ配列を作り直す（毎秒作り直すと地図側の描画がやり直しになる）
  const activeKey = allEews
    .filter((e) => isEewActive(e, now))
    .map((e) => `${e.eventKey}:${e.revision}:${e.status}`)
    .join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const eews = useMemo(() => allEews.filter((e) => isEewActive(e, Date.now())), [allEews, activeKey]);
  const alerts = collectAlerts(eews, quakes, tsunami, now);
  const demoActive = quakes.some((q) => q.source === 'demo') || allEews.some((e) => e.source === 'demo');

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
        <StatusBar conn={conn} demoActive={demoActive} />
        <AlertBanner alerts={alerts} />
      </div>

      {/* PC: 地図を全面に敷き、左右のパネルを重ねる
          スマホ: 2 列のグリッド。最新の地震を地図の左横に置き、それ以外は横幅いっぱいに並べる
          （緊急地震速報 → 最新の地震｜地図 → カメラ → 津波 → 地震履歴 → 波形） */}
      <main className="relative min-h-0 flex-1 overflow-y-auto max-lg:grid max-lg:grid-cols-[minmax(0,6.25rem)_minmax(0,1fr)] max-lg:content-start max-lg:gap-2 max-lg:p-2 max-lg:pt-[calc(var(--header-h)+0.5rem)] lg:overflow-hidden">
        <div className="h-[55dvh] min-h-72 shrink-0 overflow-hidden max-lg:order-3 max-lg:rounded-lg max-lg:border max-lg:border-slate-700/60 lg:absolute lg:inset-0 lg:h-auto">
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
          />
        </div>

        <QuakeAlert quakes={quakes} eews={eews} />
        <QuakeColumn quakes={quakes} eews={eews} selectedKey={selectedKey} onSelect={select} alerting={alerts.length > 0} />

        <RightColumn camera={camera} nearest={focus != null} tsunami={tsunami} />
      </main>

      <footer className="border-t border-slate-800 bg-slate-950">
        <NewsTicker news={news} />
        {/* スマホでは 1 行に省略し、タップで全文を表示する */}
        <p
          onClick={(e) => e.currentTarget.classList.toggle('max-lg:line-clamp-1')}
          className="px-3 pb-1 text-[10px] text-slate-500 max-lg:line-clamp-1"
        >
          出典: 気象庁（P2P地震情報・Wolfx 経由で取得し加工）／ 地図は画面下部に記載 ／ ニュース: Yahoo!・TBS・日テレ・ライブドア・Google ニュース ／ 津波予報区: 気象庁 予報区等GISデータ ／ 地震波形: EarthScope Consortium（気象庁ほか）／ ライブカメラは各配信元。本画面は公式の警報ではありません。
        </p>
      </footer>
    </div>
  );
}
