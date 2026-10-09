import { INTENSITY_LABEL, intensityRank, type QuakeEvent } from '@hazard/shared';
import { formatAgo, formatTime } from '../format';
import { useNow } from '../hooks/useNow';
import { IntensityBadge } from './IntensityBadge';
import { Panel } from './Panel';

const TSUNAMI_TEXT: Record<QuakeEvent['tsunami'], string | null> = {
  none: 'この地震による津波の心配はありません',
  nonEffective: '若干の海面変動の可能性',
  checking: '津波の有無を調査中',
  watch: '津波注意報 発表中',
  warning: '津波警報 発表中',
  unknown: null,
};

function QuakeDetail({ q }: { q: QuakeEvent }) {
  // 都道府県ごとの最大震度
  const prefs = new Map<string, QuakeEvent['points'][number]['intensity']>();
  for (const p of q.points) {
    const cur = prefs.get(p.pref);
    if (!cur || intensityRank(p.intensity) > intensityRank(cur)) prefs.set(p.pref, p.intensity);
  }
  const sorted = [...prefs].sort((a, b) => intensityRank(b[1]) - intensityRank(a[1]));
  const tsunami = TSUNAMI_TEXT[q.tsunami];
  return (
    <div className="space-y-2 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
      <div className="grid grid-cols-3 gap-1">
        <div>
          <div className="text-slate-500">M</div>
          <div className="text-base font-semibold">{q.hypocenter?.magnitude?.toFixed(1) ?? '-'}</div>
        </div>
        <div>
          <div className="text-slate-500">深さ</div>
          <div className="text-base font-semibold">
            {q.hypocenter?.depthKm == null ? '-' : q.hypocenter.depthKm === 0 ? 'ごく浅い' : `${q.hypocenter.depthKm}km`}
          </div>
        </div>
        <div>
          <div className="text-slate-500">最大震度</div>
          <div className="text-base font-semibold">{q.maxIntensity ? INTENSITY_LABEL[q.maxIntensity] : '-'}</div>
        </div>
      </div>
      {tsunami && <div className={q.tsunami === 'warning' || q.tsunami === 'watch' ? 'font-semibold text-red-400' : ''}>{tsunami}</div>}
      {sorted.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {sorted.map(([pref, i]) => (
            <li key={pref} className="flex items-center gap-1 rounded bg-slate-800 py-0.5 pr-2 pl-0.5">
              <IntensityBadge value={i} size="sm" />
              {pref}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function QuakeList({ quakes, selectedKey, onSelect }: { quakes: QuakeEvent[]; selectedKey: string | null; onSelect: (k: string | null) => void }) {
  const now = useNow(30_000);
  return (
    <Panel title="地震情報" right={`${quakes.length}件`} className="max-h-[70vh] min-h-64 flex-1 lg:max-h-none">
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
                    {formatTime(q.originTime)}
                    {q.hypocenter?.magnitude != null && ` ・ M${q.hypocenter.magnitude.toFixed(1)}`}
                    <span className="ml-1 text-slate-500">（{formatAgo(q.originTime, now)}）</span>
                  </div>
                </div>
              </button>
              {selected && <QuakeDetail q={q} />}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
