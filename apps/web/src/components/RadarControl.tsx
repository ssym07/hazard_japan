import type { RadarState } from '../hooks/useRadar';
import { frameDate, RADAR_LEGEND, SNOW_STEPS } from '../map/radarLayer';

const hm = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/**
 * 雨雲レーダーの操作。OFF のときは「雨雲」ボタンだけ、ON のときは時刻・再生・スライダー・凡例を出す。
 * 地図の下部（PC は拡大縮小ボタンの上、スマホも同じ位置）に置く
 */
export function RadarControl({ radar }: { radar: RadarState }) {
  const { enabled, toggle, frames, index, setIndex, latestIndex, playing, setPlaying, error } = radar;
  const frame = frames[index];
  /** 最新の実況との差（例: −2時間30分・+15分・+12時間） */
  const offsetText = (m: number) => {
    if (m === 0) return '最新';
    const abs = Math.abs(m);
    const text = abs >= 60 ? `${Math.floor(abs / 60)}時間${abs % 60 ? `${abs % 60}分` : ''}` : `${abs}分`;
    return `${m > 0 ? '+' : '−'}${text}`;
  };
  // スライダーは時刻に比例させる（コマの間隔が 5 分・30 分・1 時間と混ざっているため）。値は先頭のコマからの分
  const times = frames.map((f) => frameDate(f.validtime).getTime());
  const t0 = times[0] ?? 0;
  const span = Math.max(1, ((times.at(-1) ?? 0) - t0) / 60000);
  const pos = (i: number) => `${(((times[i] ?? t0) - t0) / 60000 / span) * 100}%`;
  /** スライダーの値（分）に一番近いコマ */
  const nearest = (minute: number) => {
    const target = t0 + minute * 60000;
    return times.reduce((best, t, i) => (Math.abs(t - target) < Math.abs(times[best]! - target) ? i : best), 0);
  };
  const minutes = frame && frames[latestIndex] ? Math.round((frameDate(frame.validtime).getTime() - frameDate(frames[latestIndex]!.validtime).getTime()) / 60000) : 0;

  const button = (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={enabled}
      title="気象庁の雨雲の動き（高解像度降水ナウキャスト）を重ねる"
      className={`rounded-full px-3 py-1 text-xs font-semibold ${enabled ? 'bg-sky-600 text-white' : 'text-slate-200 hover:bg-slate-700'}`}
    >
      ☂ 雨雲{enabled ? ' ON' : ''}
    </button>
  );

  if (!enabled) {
    return <div className="pointer-events-auto rounded-full border border-slate-700/60 bg-slate-900/85 p-1 shadow-lg backdrop-blur">{button}</div>;
  }

  // 横長の 1 段: [雨雲 ON][▶][時刻・種類][スライダー＋凡例][最新へ]。スマホではスライダーを 2 段目に折り返す
  return (
    <div className="pointer-events-auto flex w-[min(46rem,calc(100vw-1rem))] flex-wrap items-center gap-x-2 gap-y-1 rounded-full border border-slate-700/60 bg-slate-900/90 py-1 pl-1 pr-3 text-xs text-slate-200 shadow-lg backdrop-blur max-sm:rounded-xl">
      {button}
      {frame ? (
        <>
          <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? '停止' : '再生'} className="map-btn h-6 w-6 shrink-0 text-[10px]">
            {playing ? '❚❚' : '▶'}
          </button>
          {/* 幅を固定して、コマ送りで横の要素がずれないようにする */}
          <span className="shrink-0 whitespace-nowrap tabular-nums sm:w-[13.5rem]">
            <span className="text-sm font-semibold text-white">{hm.format(frameDate(frame.validtime))}</span>
            <span className={`ml-1.5 rounded px-1 py-0.5 text-[10px] font-bold ${frame.forecast ? 'bg-violet-600 text-white' : 'bg-slate-700 text-slate-200'}`}>
              {frame.kind === 'rasrf' ? (frame.forecast ? '予報（1時間雨量）' : '解析（1時間雨量）') : frame.forecast ? '予報' : '実況'}
            </span>
            <span className="ml-1 text-slate-400">{offsetText(minutes)}</span>
          </span>
          {frames.length > 1 && (
            <div className="min-w-0 flex-1 max-sm:basis-full">
              <div className="relative">
                {/* 予報の範囲を色で示し、最新の実況の位置に「今」の目印を付ける */}
                <div
                  className="pointer-events-none absolute top-1/2 h-1 -translate-y-1/2 rounded bg-violet-500/40"
                  style={{ left: pos(latestIndex), right: 0 }}
                />
                <div className="pointer-events-none absolute top-1/2 h-3 w-px -translate-y-1/2 bg-sky-300" style={{ left: pos(latestIndex) }} />
                <input
                  type="range"
                  min={0}
                  max={span}
                  step={5}
                  value={((times[index] ?? t0) - t0) / 60000}
                  onChange={(e) => setIndex(nearest(Number(e.target.value)))}
                  aria-label="雨雲の時刻"
                  className="relative block h-4 w-full accent-sky-500"
                />
              </div>
              <div className="flex items-center gap-1 text-[9px] leading-none text-slate-400">
                <span>mm/h</span>
                {RADAR_LEGEND.map(([mm, color]) => (
                  <span key={mm} className="flex items-center gap-0.5">
                    <span className="h-1.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
                    {mm}
                  </span>
                ))}
                {/* 雪（ローズ色）。雪のデータがない時刻（6 時間より先の予報）は区別なしと示す */}
                <span className="ml-1.5 flex items-center gap-0.5" title="雪が降っている所はローズ色（1 時間降雪量）">
                  雪
                  <span className="h-1.5 w-8 rounded-sm" style={{ background: `linear-gradient(to right, ${SNOW_STEPS.slice(0, 6).join(',')})` }} />
                  {!frame.snow && <span className="text-slate-500">（この時刻は雨雪の区別なし）</span>}
                </span>
                <span className="ml-auto max-sm:hidden">−12時間 〜 +12時間</span>
              </div>
            </div>
          )}
          {index !== latestIndex && (
            <button type="button" onClick={() => setIndex(latestIndex)} className="shrink-0 rounded px-1.5 py-0.5 text-sky-300 hover:bg-slate-800">
              最新へ
            </button>
          )}
        </>
      ) : (
        <span className="text-slate-400">{error ? '雨雲の情報を取得できませんでした' : '読み込み中…'}</span>
      )}
    </div>
  );
}
