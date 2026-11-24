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

const LABEL: Record<keyof EventState['conn'], string> = { p2p: 'P2P', wolfx: 'Wolfx', jma: '気象庁', news: 'ニュース' };

export function StatusBar({ conn, demoActive }: { conn: EventState['conn']; demoActive: boolean }) {
  const now = useNow(1000);
  const clock = clockParts(now);
  const wake = useWakeLock();
  const sound = useSound();
  return (
    // スマホでは「題名・日付・時刻」と「接続状態・ボタン」の 2 段に収める
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/10 bg-slate-950/35 px-3 py-1.5 shadow-[0_1px_12px_rgb(0_0_0/0.25)] backdrop-blur-2xl backdrop-saturate-150 [text-shadow:0_1px_3px_rgb(0_0_0/0.55)] sm:gap-x-6 sm:px-5 sm:py-3">
      <h1 className="clock text-sm font-medium tracking-[0.15em] text-white sm:text-base sm:tracking-[0.2em]">防災モニター</h1>
      <time className="clock flex items-baseline gap-2 text-white sm:gap-3" dateTime={new Date(now).toISOString()}>
        <span className="text-xs font-light tracking-wider text-slate-100 sm:text-xl">
          {clock.date}
          <span className="ml-1 text-xs text-slate-200 sm:ml-1.5 sm:text-sm">({clock.weekday})</span>
        </span>
        <span className="text-2xl leading-none font-extralight tracking-wide sm:text-5xl">{clock.time}</span>
      </time>
      {/* スマホでは接続状態とボタンを 1 段にまとめる（入りきらない小さな画面では折り返す）。PC では contents でヘッダーの並びに戻す */}
      <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap sm:contents">
        <div className="flex items-center gap-2 text-[11px] text-slate-100 sm:gap-3 sm:text-xs">
          {(Object.keys(conn) as (keyof EventState['conn'])[]).map((k) => (
            <span key={k} className="flex items-center gap-1" title={conn[k]}>
              <span className={`h-2 w-2 rounded-full ${DOT[conn[k]]}`} />
              {LABEL[k]}
            </span>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {wake.supported && (
            <button
              type="button"
              onClick={wake.toggle}
              className={`rounded px-1 py-0.5 text-[11px] sm:px-2 sm:py-1 sm:text-xs ${wake.enabled ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
            >
              スリープ<span className="max-sm:hidden">防止</span> {wake.enabled ? 'ON' : 'OFF'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (sound.enabled && !sound.unlocked) unlockAudio();
              else setSoundEnabled(!sound.enabled);
            }}
            title={sound.enabled && !sound.unlocked ? 'ブラウザの制限で音が出ません。クリックで有効化' : '震度5弱以上でアラート音を鳴らす'}
            className={`rounded px-1 py-0.5 text-[11px] sm:px-2 sm:py-1 sm:text-xs ${
              !sound.enabled ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : sound.unlocked ? 'bg-emerald-700 text-white' : 'animate-pulse bg-amber-600 text-black [text-shadow:none]'
            }`}
          >
            {!sound.enabled ? '音 OFF' : sound.unlocked ? '音 ON' : <>音を有効<span className="max-sm:hidden">にする</span></>}
          </button>
          <TrainingMenu demoActive={demoActive} />
        </div>
      </div>
    </header>
  );
}
