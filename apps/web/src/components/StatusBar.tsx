import { formatClock } from '../format';
import { useNow } from '../hooks/useNow';
import { useWakeLock } from '../hooks/useWakeLock';
import type { ConnState, EventState } from '../stores/events';

const DOT: Record<ConnState, string> = {
  open: 'bg-emerald-400',
  connecting: 'bg-amber-400 animate-pulse',
  closed: 'bg-slate-500',
  error: 'bg-red-500',
};

const LABEL: Record<keyof EventState['conn'], string> = { p2p: 'P2P', wolfx: 'Wolfx', news: 'NHK' };

export function StatusBar({ conn, demoActive, onDemo }: { conn: EventState['conn']; demoActive: boolean; onDemo: () => void }) {
  const now = useNow(1000);
  const wake = useWakeLock();
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-800 bg-slate-950 px-4 py-2">
      <h1 className="text-base font-bold tracking-wider">防災モニター</h1>
      <time className="font-mono text-sm text-slate-300 tabular-nums">{formatClock(now)}</time>
      <div className="flex items-center gap-3 text-xs text-slate-400">
        {(Object.keys(conn) as (keyof EventState['conn'])[]).map((k) => (
          <span key={k} className="flex items-center gap-1" title={conn[k]}>
            <span className={`h-2 w-2 rounded-full ${DOT[conn[k]]}`} />
            {LABEL[k]}
          </span>
        ))}
      </div>
      <div className="ml-auto flex items-center gap-2">
        {wake.supported && (
          <button
            type="button"
            onClick={wake.toggle}
            className={`rounded px-2 py-1 text-xs ${wake.enabled ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
          >
            スリープ防止 {wake.enabled ? 'ON' : 'OFF'}
          </button>
        )}
        <button
          type="button"
          onClick={onDemo}
          className={`rounded px-2 py-1 text-xs ${demoActive ? 'bg-amber-600 text-black' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
        >
          {demoActive ? 'デモ終了' : 'デモ'}
        </button>
      </div>
    </header>
  );
}
