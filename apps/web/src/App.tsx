import type { LatLng } from '@hazard/shared';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AlertBanner, collectAlerts } from './components/AlertBanner';
import { CameraPanel, cameras, useCameraSelection } from './components/CameraPanel';
import { EewPanel } from './components/EewPanel';
import { NewsTicker } from './components/NewsTicker';
import { LatestQuake, QuakeList } from './components/QuakeList';
import { StatusBar } from './components/StatusBar';
import { TsunamiPanel } from './components/TsunamiPanel';
import { injectDemo } from './demo';
import { useEventStream } from './hooks/useEventStream';
import { useNow } from './hooks/useNow';
import { LAYOUT_EVENT, MapView } from './map/MapView';
import { clearDemo, isEewActive, select, useEvents } from './stores/events';

export function App() {
  useEventStream();
  // ?demo でデモイベントを読み込んだ状態で起動（画面確認用）
  useEffect(() => {
    if (new URLSearchParams(location.search).has('demo')) injectDemo();
  }, []);
  const now = useNow(1000);
  const quakes = useEvents((s) => s.quakes);
  const allEews = useEvents((s) => s.eews);
  const tsunami = useEvents((s) => s.tsunami);
  const news = useEvents((s) => s.news);
  const conn = useEvents((s) => s.conn);
  const selectedKey = useEvents((s) => s.selectedKey);

  const eews = useMemo(() => allEews.filter((e) => isEewActive(e, now)), [allEews, now]);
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

  const camera = useCameraSelection(focus);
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
        <StatusBar conn={conn} demoActive={demoActive} onDemo={demoActive ? clearDemo : injectDemo} />
        <AlertBanner alerts={alerts} />
      </div>

      {/* PC: 地図を全面に敷き、左右のパネルを重ねる ／ スマホ: 地図の下にパネルを縦に並べる */}
      <main className="relative min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
        <div className="h-[62vh] min-h-80 lg:absolute lg:inset-0 lg:h-auto">
          <MapView
            quakes={quakes}
            eews={eews}
            selectedKey={selectedKey}
            onSelect={select}
            cameras={cameras}
            activeCameraId={camera.active?.id}
            onCameraSelect={chooseCamera}
          />
        </div>

        <aside className="flex flex-col gap-2 p-2 lg:pointer-events-none lg:absolute lg:top-[calc(var(--header-h)+0.75rem)] lg:bottom-14 lg:left-3 lg:w-[22rem] lg:p-0 [&>*]:pointer-events-auto">
          <EewPanel eews={eews} />
          {quakes[0] && <LatestQuake q={quakes[0]} selected={quakes[0].eventKey === selectedKey} onSelect={select} />}
          <QuakeList quakes={quakes.slice(1)} selectedKey={selectedKey} onSelect={select} />
        </aside>

        <aside className="flex flex-col gap-2 p-2 lg:absolute lg:top-[calc(var(--header-h)+0.75rem)] lg:right-3 lg:max-h-[calc(100%-var(--header-h)-4.25rem)] lg:w-[26rem] lg:overflow-y-auto lg:p-0">
          <div id="camera-panel" className="scroll-mt-2">
            <CameraPanel sorted={camera.sorted} active={camera.active} onChoose={camera.choose} nearest={focus != null} />
          </div>
          <TsunamiPanel tsunami={tsunami} />
          <section className="rounded-lg border border-slate-700/60 bg-slate-900/85 p-3 text-xs text-slate-400 shadow-lg backdrop-blur">
            <h2 className="mb-1 font-semibold text-slate-300">土砂災害</h2>
            未実装（フェーズ4で気象庁キキクルを表示予定）
          </section>
        </aside>
      </main>

      <footer className="border-t border-slate-800 bg-slate-950">
        <NewsTicker news={news} />
        <p className="px-3 pb-1 text-[10px] text-slate-500">
          出典: 気象庁（P2P地震情報・Wolfx 経由で取得し加工）／ 地図は画面下部に記載 ／ NHK ニュース ／ ライブカメラは各配信元。本画面は公式の警報ではありません。
        </p>
      </footer>
    </div>
  );
}
