import { INTENSITY_COLOR, INTENSITY_LABEL, intensityRank, type QuakeEvent } from '@hazard/shared';
import { formatAgo, formatDepth, formatQuakeTime } from '../format';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { useNow } from '../hooks/useNow';
import { IntensityBadge } from './IntensityBadge';
import { Panel } from './Panel';

const TSUNAMI_TEXT: Record<QuakeEvent['tsunami'], string | null> = {
  none: '津波の心配なし',
  nonEffective: '若干の海面変動の可能性',
  checking: '津波の有無を調査中',
  watch: '津波注意報 発表中',
  warning: '津波警報 発表中',
  unknown: null,
};

/** 都道府県ごとの最大震度（大きい順） */
function prefIntensities(q: QuakeEvent) {
  const prefs = new Map<string, QuakeEvent['points'][number]['intensity']>();
  for (const p of q.points) {
    const cur = prefs.get(p.pref);
    if (!cur || intensityRank(p.intensity) > intensityRank(cur)) prefs.set(p.pref, p.intensity);
  }
  return [...prefs].sort((a, b) => intensityRank(b[1]) - intensityRank(a[1]));
}

function PrefChips({ q, limit }: { q: QuakeEvent; limit?: number }) {
  const prefs = prefIntensities(q);
  if (prefs.length === 0) return null;
  const shown = limit ? prefs.slice(0, limit) : prefs;
  return (
    <ul className="flex flex-wrap gap-1 text-xs">
      {shown.map(([pref, i]) => (
        <li key={pref} className="flex items-center gap-1 rounded bg-slate-800/80 py-0.5 pr-2 pl-0.5">
          <IntensityBadge value={i} size="sm" />
          {pref}
        </li>
      ))}
      {limit && prefs.length > limit && <li className="self-center text-slate-500">ほか{prefs.length - limit}件</li>}
    </ul>
  );
}

/** 最新の地震。タップしなくても規模・深さ・震度が読めるよう大きく表示する */
interface LatestQuakeProps {
  q: QuakeEvent;
  selected: boolean;
  onSelect: (k: string | null) => void;
  className?: string;
}

/**
 * 最新の地震。タップしなくても規模・深さ・震度が読めるよう大きく表示する。
 * スマホでは地図の上端に重ねる横長の窓にし、タップで都道府県ごとの震度を開く。
 */
export function LatestQuake({ q, selected, onSelect, className = '' }: LatestQuakeProps) {
  const desktop = useIsDesktop();
  const color = q.maxIntensity ? INTENSITY_COLOR[q.maxIntensity] : { bg: '#334155', fg: '#e2e8f0' };
  const tsunami = TSUNAMI_TEXT[q.tsunami];
  const tsunamiAlert = q.tsunami === 'warning' || q.tsunami === 'watch';
  const magnitude = q.hypocenter?.magnitude?.toFixed(1) ?? '-';
  const depth = formatDepth(q.hypocenter?.depthKm);
  if (!desktop) {
    return (
      <section className={`overflow-hidden rounded-lg border border-slate-700/60 bg-slate-900/80 shadow-lg backdrop-blur ${className}`}>
        <button
          type="button"
          onClick={() => onSelect(selected ? null : q.eventKey)}
          aria-expanded={selected}
          className="flex w-full items-center gap-2.5 p-2 text-left"
        >
          <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-md" style={{ backgroundColor: color.bg, color: color.fg }}>
            <span className="text-[8px] leading-none font-semibold">最大震度</span>
            <span className="mt-0.5 text-xl leading-none font-bold">{q.maxIntensity ? INTENSITY_LABEL[q.maxIntensity] : '-'}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5">
              <span className="truncate text-sm font-bold text-white">{q.hypocenter?.name || '震源調査中'}</span>
              {q.source === 'demo' && <span className="shrink-0 text-[10px] text-amber-400">デモ</span>}
              <span className="ml-auto shrink-0 text-[10px] text-slate-400">最新の地震 {selected ? '▴' : '▾'}</span>
            </div>
            <div className="truncate text-[11px] text-slate-300 tabular-nums">
              {formatQuakeTime(q.originTime)} ・ M{magnitude} ・ {depth}
              {tsunami && (
                <>
                  {' ・ '}
                  <span className={tsunamiAlert ? 'font-bold text-red-400' : ''}>{tsunami}</span>
                </>
              )}
            </div>
          </div>
        </button>
        {selected && (
          <div className="border-t border-slate-800 p-2">
            <PrefChips q={q} />
          </div>
        )}
      </section>
    );
  }
  return (
    <Panel title="最新の地震" right={q.source === 'demo' ? <span className="text-amber-400">デモ</span> : undefined} className={`shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => onSelect(selected ? null : q.eventKey)}
        className={`block w-full space-y-2.5 p-3 text-left hover:bg-slate-800/40 ${selected ? 'bg-slate-800/50' : ''}`}
      >
        <div
          className="flex items-center justify-between rounded-md px-4 py-2"
          style={{ backgroundColor: color.bg, color: color.fg }}
        >
          <span className="text-lg font-semibold">最大震度</span>
          <span className="text-4xl leading-none font-bold">{q.maxIntensity ? INTENSITY_LABEL[q.maxIntensity] : '-'}</span>
        </div>
        <div>
          <div className="text-xs leading-tight text-slate-400">{formatQuakeTime(q.originTime)}</div>
          <div className="text-xl leading-tight font-bold text-white">{q.hypocenter?.name || '震源調査中'}</div>
        </div>
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded bg-slate-800/70 px-3 py-1.5">
            <dt className="text-xs text-slate-400">マグニチュード</dt>
            <dd className="text-2xl leading-tight font-semibold tabular-nums">{magnitude}</dd>
          </div>
          <div className="rounded bg-slate-800/70 px-3 py-1.5">
            <dt className="text-xs text-slate-400">深さ</dt>
            <dd className="text-2xl leading-tight font-semibold tabular-nums">{depth}</dd>
          </div>
        </dl>
        {tsunami && (
          <div
            className={`rounded px-3 py-1.5 text-center text-sm leading-tight font-semibold ${tsunamiAlert ? 'bg-red-700 text-white' : 'bg-slate-800/70 text-slate-200'}`}
          >
            {tsunami}
          </div>
        )}
        <PrefChips q={q} limit={selected ? undefined : 6} />
      </button>
    </Panel>
  );
}

interface QuakeListProps {
  quakes: QuakeEvent[];
  selectedKey: string | null;
  onSelect: (k: string | null) => void;
  className?: string;
}

export function QuakeList({ quakes, selectedKey, onSelect, className = '' }: QuakeListProps) {
  const now = useNow(30_000);
  return (
    <Panel title="地震履歴" right={`${quakes.length}件`} className={`max-h-[18rem] flex-1 max-lg:flex-none lg:max-h-none lg:min-h-24 ${className}`}>
      {quakes.length === 0 && <p className="p-3 text-sm text-slate-500">受信待ち…</p>}
      <ul className="divide-y divide-slate-800">
        {quakes.map((q) => {
          const selected = q.eventKey === selectedKey;
          return (
            <li key={q.eventKey}>
              <button
                type="button"
                onClick={() => onSelect(selected ? null : q.eventKey)}
                className={`flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-slate-800/60 ${selected ? 'bg-slate-800' : ''}`}
              >
                <IntensityBadge value={q.maxIntensity} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-100">
                    {q.source === 'demo' && <span className="mr-1 text-amber-400">[デモ]</span>}
                    {q.hypocenter?.name || '震源調査中'}
                  </div>
                  <div className="text-xs text-slate-400">
                    {formatQuakeTime(q.originTime)}
                    <span className="ml-1 text-slate-500">（{formatAgo(q.originTime, now)}）</span>
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <div className="text-sm font-semibold text-slate-100">M{q.hypocenter?.magnitude?.toFixed(1) ?? '-'}</div>
                  <div className="text-xs text-slate-400">{formatDepth(q.hypocenter?.depthKm)}</div>
                </div>
              </button>
              {selected && (
                <div className="bg-slate-950/60 px-3 py-2">
                  {TSUNAMI_TEXT[q.tsunami] && <p className="mb-1.5 text-xs text-slate-300">{TSUNAMI_TEXT[q.tsunami]}</p>}
                  <PrefChips q={q} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

