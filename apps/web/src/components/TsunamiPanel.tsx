import type { TsunamiEvent, TsunamiGrade } from '@hazard/shared';
import { formatHM, formatTime } from '../format';
import { Panel } from './Panel';

const GRADE: Record<TsunamiGrade, { label: string; cls: string }> = {
  'major-warning': { label: '大津波警報', cls: 'bg-fuchsia-700 text-white' },
  warning: { label: '津波警報', cls: 'bg-red-600 text-white' },
  advisory: { label: '津波注意報', cls: 'bg-yellow-400 text-black' },
  forecast: { label: '津波予報', cls: 'bg-sky-700 text-white' },
};

const ORDER: TsunamiGrade[] = ['major-warning', 'warning', 'advisory', 'forecast'];

export function TsunamiPanel({ tsunami }: { tsunami: TsunamiEvent | null }) {
  const active = tsunami && !tsunami.cancelled && tsunami.areas.length > 0;
  return (
    <Panel title="津波情報" right={tsunami ? formatTime(tsunami.issuedAt) : undefined} className="max-h-72 shrink-0">
      {!active ? (
        <p className="p-3 text-sm text-slate-400">現在、津波警報・注意報は発表されていません</p>
      ) : (
        <ul className="divide-y divide-slate-800">
          {[...tsunami.areas]
            .sort((a, b) => ORDER.indexOf(a.grade) - ORDER.indexOf(b.grade))
            .map((a) => (
              <li key={a.name} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-bold ${GRADE[a.grade].cls}`}>{GRADE[a.grade].label}</span>
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                <span className="shrink-0 text-xs text-slate-400">
                  {a.firstArrival === 'arrived' ? '到達' : a.firstArrival === 'soon' || a.immediate ? 'ただちに' : a.firstArrival ? formatHM(a.firstArrival) : ''}
                  {a.maxHeight && ` / ${a.maxHeight}`}
                </span>
              </li>
            ))}
        </ul>
      )}
    </Panel>
  );
}
