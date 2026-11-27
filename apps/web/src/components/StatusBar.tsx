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

interface Props {
  conn: EventState['conn'];
  demoActive: boolean;
  /** 左の列（震度のブロック）を表示する設定か */
  quakePanel: boolean;
  /** 速報が出ていて、設定に関係なく表示している */
  quakePanelForced: boolean;
  onQuakePanel: (visible: boolean) => void;
  /** 各地の気温を表示するか */
  temps: boolean;
  /** 表示中の気温の観測時刻 */
  tempsTime: string | null;
  tempsError: boolean;
  onTemps: (visible: boolean) => void;
  /** 雨雲レーダーを表示するか */
  radar: boolean;
  onRadar: () => void;
}

const hm = (iso: string) => iso.slice(11, 16);

export function StatusBar({ conn, demoActive, quakePanel, quakePanelForced, onQuakePanel, temps, tempsTime, tempsError, onTemps, radar, onRadar }: Props) {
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
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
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
          <label
            title={quakePanelForced && !quakePanel ? '速報が出ている間は、非表示にしていても表示します' : '左の震度のブロック（最新の地震・地震履歴）を表示する'}
            className="flex cursor-pointer items-center gap-1 rounded bg-slate-800 px-1 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700 sm:px-2 sm:py-1 sm:text-xs"
          >
            <input type="checkbox" checked={quakePanel} onChange={(e) => onQuakePanel(e.target.checked)} className="h-3 w-3 accent-sky-500" />
            震度
          </label>
          <label
            title={tempsError ? '気温を取得できませんでした' : '各地の気温（アメダス、10 分ごとに更新）を地図に表示する'}
            className="flex cursor-pointer items-center gap-1 rounded bg-slate-800 px-1 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700 sm:px-2 sm:py-1 sm:text-xs"
          >
            <input type="checkbox" checked={temps} onChange={(e) => onTemps(e.target.checked)} className="h-3 w-3 accent-sky-500" />
            気温
            {temps && (tempsError ? <span className="text-red-300">!</span> : tempsTime && <span className="tabular-nums text-slate-400">{hm(tempsTime)}</span>)}
          </label>
          <label
            title="雨雲レーダー（気象庁 雨雲の動き・今後の雨、雪はローズ色）を地図に重ねる"
            className="flex cursor-pointer items-center gap-1 rounded bg-slate-800 px-1 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700 sm:px-2 sm:py-1 sm:text-xs"
          >
            <input type="checkbox" checked={radar} onChange={onRadar} className="h-3 w-3 accent-sky-500" />
            雨雲
          </label>
          <TrainingMenu demoActive={demoActive} />
        </div>
      </div>
    </header>
  );
}
