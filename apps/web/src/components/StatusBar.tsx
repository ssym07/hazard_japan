import { clockParts } from '../format';
import { useNow } from '../hooks/useNow';
import { useWakeLock } from '../hooks/useWakeLock';
import { setSoundEnabled, unlockAudio, useSound } from '../sound';
import { TrainingMenu } from './TrainingMenu';
import type { ConnState, EventState } from '../stores/events';

const DOT: Record<ConnState, string> = {
  open: 'bg-emerald-400',
  connecting: 'bg-amber-400 animate-pulse',
  closed: 'bg-slate-500',
  error: 'bg-red-500',
};

const LABEL: Record<keyof EventState['conn'], string> = { p2p: 'P2P', wolfx: 'Wolfx', news: 'ニュース' };

export function StatusBar({ conn, demoActive }: { conn: EventState['conn']; demoActive: boolean }) {
  const now = useNow(1000);
  const clock = clockParts(now);
  const wake = useWakeLock();
  const sound = useSound();
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-white/10 bg-slate-950/35 px-4 shadow-[0_1px_12px_rgb(0_0_0/0.25)] backdrop-blur-2xl backdrop-saturate-150 [text-shadow:0_1px_3px_rgb(0_0_0/0.55)] py-2.5 sm:px-5 sm:py-3">
      <h1 className="clock text-base font-medium tracking-[0.2em] text-white">防災モニター</h1>
      <time className="clock flex items-baseline gap-3 text-white" dateTime={new Date(now).toISOString()}>
        <span className="text-sm font-light tracking-wider text-slate-100 sm:text-xl">
          {clock.date}
          <span className="ml-1.5 text-sm text-slate-200">({clock.weekday})</span>
        </span>
        <span className="text-3xl leading-none font-extralight tracking-wide sm:text-5xl">{clock.time}</span>
      </time>
      <div className="flex items-center gap-3 text-xs text-slate-100">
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
          onClick={() => {
            if (sound.enabled && !sound.unlocked) unlockAudio();
            else setSoundEnabled(!sound.enabled);
          }}
          title={sound.enabled && !sound.unlocked ? 'ブラウザの制限で音が出ません。クリックで有効化' : '震度5弱以上でアラート音を鳴らす'}
          className={`rounded px-2 py-1 text-xs ${
            !sound.enabled ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : sound.unlocked ? 'bg-emerald-700 text-white' : 'animate-pulse bg-amber-600 text-black [text-shadow:none]'
          }`}
        >
          {!sound.enabled ? '音 OFF' : sound.unlocked ? '音 ON' : '音を有効にする'}
        </button>
        <TrainingMenu demoActive={demoActive} />
      </div>
    </header>
  );
}
