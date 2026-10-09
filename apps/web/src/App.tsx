import type { LatLng } from '@hazard/shared';
import { useEffect, useMemo } from 'react';
import { AlertBanner, collectAlerts } from './components/AlertBanner';
import { CameraPanel } from './components/CameraPanel';
import { EewPanel } from './components/EewPanel';
import { NewsTicker } from './components/NewsTicker';
import { QuakeList } from './components/QuakeList';
import { StatusBar } from './components/StatusBar';
import { TsunamiPanel } from './components/TsunamiPanel';
import { injectDemo } from './demo';
import { useEventStream } from './hooks/useEventStream';
import { useNow } from './hooks/useNow';
import { MapView } from './map/MapView';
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

  return (
    <div className="flex h-dvh flex-col bg-slate-950 text-slate-100">
      <StatusBar conn={conn} demoActive={demoActive} onDemo={demoActive ? clearDemo : injectDemo} />
      <AlertBanner alerts={alerts} />

      <main className="grid min-h-0 flex-1 grid-cols-1 content-start gap-2 lg:content-stretch overflow-y-auto p-2 lg:grid-cols-[minmax(280px,22rem)_1fr_minmax(300px,26rem)] lg:overflow-hidden">
        {/* 地図: スマホでは最上段、PC では中央 */}
        <div className="relative h-[55vh] min-h-80 overflow-hidden rounded-lg border border-slate-800 lg:order-2 lg:h-auto">
          <MapView quakes={quakes} eews={eews} selectedKey={selectedKey} onSelect={select} />
        </div>

        <aside className="flex flex-col gap-2 lg:order-1 lg:min-h-0">
          <EewPanel eews={eews} />
          <QuakeList quakes={quakes} selectedKey={selectedKey} onSelect={select} />
        </aside>

        <aside className="flex flex-col gap-2 lg:order-3 lg:min-h-0 lg:overflow-y-auto">
          <CameraPanel focus={focus} />
          <TsunamiPanel tsunami={tsunami} />
          <section className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-xs text-slate-400">
            <h2 className="mb-1 font-semibold text-slate-300">土砂災害</h2>
            未実装（フェーズ4で気象庁キキクルを表示予定）
          </section>
        </aside>
      </main>

      <footer className="border-t border-slate-800 bg-slate-950">
        <NewsTicker news={news} />
        <p className="px-3 pb-1 text-[10px] text-slate-500">
          出典: 気象庁（P2P地震情報・Wolfx 経由で取得し加工）／ 地理院タイル ／ NHK ニュース。本画面は公式の警報ではありません。
        </p>
      </footer>
    </div>
  );
}
