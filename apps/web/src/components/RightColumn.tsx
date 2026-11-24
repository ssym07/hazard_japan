import type { TsunamiEvent } from '@hazard/shared';
import type { WeatherWarnings } from '../stores/events';
import { useLayoutEffect, useRef } from 'react';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { COLUMN_ZOOM, HANDLE_H, measure, useResizableColumn } from '../hooks/useResizableColumn';
import { CameraPanel, type Camera } from './CameraPanel';
import { ColumnHandle } from './ColumnHandle';
import { TsunamiPanel } from './TsunamiPanel';
import { WaveformPanel } from './WaveformPanel';
import { WeatherPanel } from './WeatherPanel';

/** パネル間の間隔（gap-2） */
const GAP = 8;
/** パネル見出しの高さ（縮小前。映像だけ表示するときの最小の高さの計算用） */
const PANEL_HEADER_H = 42;

interface Props {
  camera: { sorted: Camera[]; active: Camera | undefined; choose: (id: string) => void };
  nearest: boolean;
  tsunami: TsunamiEvent | null;
  weather: WeatherWarnings | null;
}

/**
 * 右の列（ライブカメラ・津波情報・気象警報と河川・地震波形）。
 * PC では上端のつまみをドラッグして高さを変えられる。低くするほど下のパネルから隠れ、
 * 最小にするとライブカメラの映像だけが残る。
 */
export function RightColumn({ camera, nearest, tsunami, weather }: Props) {
  const cam = useRef<HTMLDivElement>(null);
  const tsu = useRef<HTMLDivElement>(null);
  const wea = useRef<HTMLDivElement>(null);
  const wave = useRef<HTMLDivElement>(null);
  /** 各パネルを表示していたときの高さ（隠している間は最後に測った値を使う） */
  const heights = useRef({ camFull: 0, tsunami: 0, weather: 0, wave: 0 });

  const { aside, offset, height, dragging, handleProps } = useResizableColumn(
    'hazard:right-offset',
    // 最小は「つまみ＋見出し＋16:9 の映像」。映像は列の幅いっぱいに表示される
    () => HANDLE_H + PANEL_HEADER_H * COLUMN_ZOOM + ((aside.current?.clientWidth ?? 333) * 9) / 16 + 2,
    [cam],
  );
  const desktop = useIsDesktop();

  // つまみで下げたときは、列の高さに収まるものだけを表示する（下のパネルから順に隠す）。
  // 一番上まで上げているときは全部表示し、はみ出す分は列の中でスクロールする
  const h = heights.current;
  const room = height == null ? Infinity : height - HANDLE_H;
  const level = !desktop || offset === 0
    ? 'all'
    : room >= h.camFull + GAP + h.tsunami + GAP + h.weather + GAP + h.wave
      ? 'all'
      : room >= h.camFull + GAP + h.tsunami + GAP + h.weather
        ? 'weather'
        : room >= h.camFull + GAP + h.tsunami
          ? 'tsunami'
          : room >= h.camFull
            ? 'camera'
            : 'video';

  // 表示中のパネルの高さを記録する
  useLayoutEffect(() => {
    if (level !== 'video' && cam.current) h.camFull = measure(cam.current);
    if (tsu.current) h.tsunami = measure(tsu.current);
    if (wea.current) h.weather = measure(wea.current);
    if (wave.current) h.wave = measure(wave.current);
  });

  return (
    <aside
      ref={aside}
      style={{ ['--col-offset' as string]: `${offset}px` }}
      // スマホでは列の箱を取り払い（contents）、中のパネルを App 側の並びに組み込む
      className={`max-lg:contents lg:pointer-events-none lg:absolute lg:top-[calc(var(--header-h)+0.75rem+var(--col-offset))] lg:bottom-20 lg:right-3 lg:flex lg:w-[20.8rem] lg:flex-col lg:gap-2 lg:p-0 [&>*]:pointer-events-auto ${offset === 0 ? 'lg:overflow-y-auto' : 'lg:overflow-hidden'} ${
        dragging ? '' : 'lg:transition-[top] lg:duration-300 lg:ease-out'
      } ${level === 'all' ? '' : 'lg:justify-end'}`}
    >
      <ColumnHandle label="右の列の高さを変える" title="ドラッグで高さを変更（ダブルクリックで全表示／映像だけ）" {...handleProps} />

      {/* 中のパネルは COLUMN_ZOOM（0.8）で縮小する */}
      <div ref={cam} id="camera-panel" className="shrink-0 scroll-mt-[calc(var(--header-h)+0.5rem)] max-lg:order-4 max-lg:mx-2 lg:[zoom:0.8]">
        <CameraPanel sorted={camera.sorted} active={camera.active} onChoose={camera.choose} nearest={nearest} videoOnly={level === 'video'} />
      </div>
      {(level === 'all' || level === 'weather' || level === 'tsunami') && (
        <div ref={tsu} className="shrink-0 max-lg:order-2 max-lg:mx-2 lg:[zoom:0.8]">
          <TsunamiPanel tsunami={tsunami} />
        </div>
      )}
      {(level === 'all' || level === 'weather') && (
        <div ref={wea} className="shrink-0 max-lg:order-2 max-lg:mx-2 lg:[zoom:0.8]">
          <WeatherPanel weather={weather} />
        </div>
      )}
      {level === 'all' && (
        <div ref={wave} className="shrink-0 max-lg:order-5 max-lg:mx-2 lg:[zoom:0.8]">
          <WaveformPanel />
        </div>
      )}
    </aside>
  );
}
