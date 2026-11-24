import { useEffect, useRef, useState } from 'react';
import { injectDemo, injectHeavySnowDemo, injectSnowDemo, injectWeatherDemo } from '../demo';
import { useNow } from '../hooks/useNow';
import { scenarios, startReplay, stopReplay, useReplay } from '../replay';
import { playAlert, TIER_LABEL, unlockAudio, type AlertTier } from '../sound';
import { clearDemo } from '../stores/events';

/** ヘッダーの「訓練」メニュー。静止デモと、緊急地震速報の訓練リプレイを選べる */
export function TrainingMenu({ demoActive }: { demoActive: boolean }) {
  const replay = useReplay();
  const now = useNow(1000);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // メニューの外をクリックしたら閉じる
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (replay.scenarioId) {
    const sc = scenarios.find((s) => s.id === replay.scenarioId);
    const elapsed = replay.startedAt ? Math.floor((now - replay.startedAt) / 1000) : 0;
    return (
      <button type="button" onClick={stopReplay} className="rounded bg-amber-600 px-1 py-0.5 text-[11px] sm:px-2 sm:py-1 sm:text-xs text-black [text-shadow:none]">
        {/* スマホでは幅が足りないので、シナリオ名を省いて「■ 訓練 12秒」とだけ出す */}
        ■ 訓練<span className="max-sm:hidden">停止（{sc?.title} / 発生から{elapsed}秒）</span>
        <span className="sm:hidden"> {elapsed}秒</span>
      </button>
    );
  }

  if (demoActive) {
    return (
      <button type="button" onClick={clearDemo} className="rounded bg-amber-600 px-1 py-0.5 text-[11px] sm:px-2 sm:py-1 sm:text-xs text-black [text-shadow:none]">
        デモ終了
      </button>
    );
  }

  const choose = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="rounded bg-slate-800 px-1 py-0.5 text-[11px] sm:px-2 sm:py-1 sm:text-xs text-slate-300 hover:bg-slate-700"
      >
        訓練 ▾
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-80 overflow-hidden rounded-lg border border-slate-700 bg-slate-900/95 text-sm shadow-xl backdrop-blur [text-shadow:none]">
          <p className="border-b border-slate-800 px-3 py-2 text-xs text-slate-400">緊急地震速報 訓練リプレイ（架空のシナリオ）</p>
          <ul>
            {scenarios.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={choose(() => startReplay(s.id))} className="block w-full px-3 py-2 text-left hover:bg-slate-800">
                  <span className="block font-medium text-slate-100">{s.title}</span>
                  <span className="block text-xs text-slate-400">{s.description}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="border-t border-slate-800 px-3 py-2">
            <p className="mb-1.5 text-xs text-slate-400">アラート音の試し聞き</p>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(TIER_LABEL) as AlertTier[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={async () => {
                    await unlockAudio();
                    playAlert(t, { force: true });
                  }}
                  className="rounded bg-slate-800 px-1 py-0.5 text-[11px] sm:px-2 sm:py-1 sm:text-xs text-slate-200 hover:bg-slate-700"
                >
                  ▶ {TIER_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
          <button type="button" onClick={choose(injectDemo)} className="block w-full border-t border-slate-800 px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-800">
            静止デモ（駿河湾 震度6弱・津波警報）
          </button>
          <button type="button" onClick={choose(injectWeatherDemo)} className="block w-full border-t border-slate-800 px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-800">
            静止デモ（大雨: 球磨川の氾濫・土砂災害特別警報）
          </button>
          <button type="button" onClick={choose(injectSnowDemo)} className="block w-full border-t border-slate-800 px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-800">
            静止デモ（大雪: 2018年2月 北陸の大雪を参考）
          </button>
          <button type="button" onClick={choose(injectHeavySnowDemo)} className="block w-full border-t border-slate-800 px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-800">
            静止デモ（大雪特別警報: 2014年2月 関東甲信の大雪を参考・架空）
          </button>
        </div>
      )}
    </div>
  );
}
