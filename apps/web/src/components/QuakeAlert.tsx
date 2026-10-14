import { INTENSITY_COLOR, INTENSITY_LABEL, intensityRank, type EewEvent, type Intensity, type QuakeEvent } from '@hazard/shared';
import { useEffect, useRef, useState } from 'react';
import { formatDepth, formatQuakeTime } from '../format';
import { playAlert, stopAlert, tierFor } from '../sound';

/** 発生からこの時間を過ぎた地震ではアラートを出さない（起動時に読み込む履歴で鳴らさないため） */
const RECENT_MS = 10 * 60 * 1000;
/** アラート表示を自動で閉じるまでの時間 */
const AUTO_DISMISS_MS = 60 * 1000;

interface Alert {
  key: string;
  kind: 'quake' | 'eew';
  intensity: Intensity;
  isWarning: boolean;
  training: boolean;
  place: string;
  originTime: string;
  magnitude: number | null;
  depthKm: number | null;
}

/** 緊急地震速報の予想震度の上限（「〜程度以上」は下限） */
function eewTop(e: EewEvent): Intensity | null {
  const r = e.maxIntensity;
  if (!r) return null;
  return r.to === 'over' ? r.from : r.to;
}

/**
 * 震度5弱以上（地震情報の最大震度、または緊急地震速報の予想震度）でアラートを出し、震度に応じた音を鳴らす。
 * 同じ地震は、続報で震度が上がったときだけ再度鳴らす。
 */
function useQuakeAlert(quakes: QuakeEvent[], eews: EewEvent[]) {
  const alerted = useRef(new Map<string, number>());
  const [alert, setAlert] = useState<Alert | null>(null);

  useEffect(() => {
    const now = Date.now();
    const candidates: Alert[] = [];
    for (const e of eews) {
      const top = eewTop(e);
      if (e.status === 'cancelled' || !tierFor(top) || now - Date.parse(e.originTime) > RECENT_MS) continue;
      candidates.push({
        key: e.eventKey,
        kind: 'eew',
        intensity: top!,
        isWarning: e.isWarning,
        training: e.status === 'training' || e.source === 'demo',
        place: e.hypocenter?.name ?? '震源不明',
        originTime: e.originTime,
        magnitude: e.hypocenter?.magnitude ?? null,
        depthKm: e.hypocenter?.depthKm ?? null,
      });
    }
    for (const q of quakes.slice(0, 5)) {
      if (!tierFor(q.maxIntensity) || now - Date.parse(q.originTime) > RECENT_MS) continue;
      candidates.push({
        key: q.eventKey,
        kind: 'quake',
        intensity: q.maxIntensity!,
        isWarning: false,
        training: q.status === 'training' || q.source === 'demo',
        place: q.hypocenter?.name || '震源調査中',
        originTime: q.originTime,
        magnitude: q.hypocenter?.magnitude ?? null,
        depthKm: q.hypocenter?.depthKm ?? null,
      });
    }

    // まだ鳴らしていない（または震度が上がった）ものの中で、最も強いものを出す
    const fresh = candidates.filter((c) => intensityRank(c.intensity) > (alerted.current.get(`${c.kind}:${c.key}`) ?? 0));
    if (fresh.length === 0) return;
    for (const c of fresh) alerted.current.set(`${c.kind}:${c.key}`, intensityRank(c.intensity));
    const top = fresh.reduce((a, b) => (intensityRank(b.intensity) > intensityRank(a.intensity) ? b : a));
    setAlert(top);
    const tier = tierFor(top.intensity);
    if (tier) playAlert(tier);
  }, [quakes, eews]);

  useEffect(() => {
    if (!alert) return;
    const t = setTimeout(() => setAlert(null), AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [alert]);

  return { alert, dismiss: () => setAlert(null) };
}

export function QuakeAlert({ quakes, eews }: { quakes: QuakeEvent[]; eews: EewEvent[] }) {
  const { alert, dismiss } = useQuakeAlert(quakes, eews);
  if (!alert) return null;
  const color = INTENSITY_COLOR[alert.intensity];
  const heading =
    alert.kind === 'eew' ? `緊急地震速報（${alert.isWarning ? '警報' : '予報'}）` : '地震情報';
  const intensityText = `震度${INTENSITY_LABEL[alert.intensity]}`;

  return (
    // スマホでは地図を隠しすぎないよう、文字と余白を小さくした細い窓にする
    <div className="pointer-events-none absolute inset-x-0 top-[calc(var(--header-h)+0.5rem)] z-30 flex justify-center px-2 lg:top-[calc(var(--header-h)+1rem)] lg:px-4">
      <section
        role="alertdialog"
        aria-label={`${heading} ${intensityText}`}
        className="quake-alert pointer-events-auto w-full max-w-xl overflow-hidden rounded-lg border-2 bg-slate-950/90 shadow-2xl backdrop-blur-xl lg:rounded-xl lg:border-4"
        style={{ borderColor: color.bg, ['--alert-color' as string]: color.bg }}
      >
        <header className="flex items-center justify-between px-3 py-1 text-xs font-bold lg:px-4 lg:py-2 lg:text-sm" style={{ backgroundColor: color.bg, color: color.fg }}>
          <span>
            {alert.training && '［訓練］'}
            {heading}
          </span>
          <span className="font-normal">{formatQuakeTime(alert.originTime)}</span>
        </header>
        <div className="flex items-center gap-3 px-3 py-2 lg:gap-4 lg:px-4 lg:py-4">
          <div className="shrink-0 rounded-lg px-2.5 py-1 text-center lg:px-4 lg:py-2" style={{ backgroundColor: color.bg, color: color.fg }}>
            <div className="text-[10px] font-semibold lg:text-xs">{alert.kind === 'eew' ? '予想震度' : '最大震度'}</div>
            <div className="text-3xl leading-none font-black lg:text-5xl">{INTENSITY_LABEL[alert.intensity]}</div>
          </div>
          <div className="min-w-0">
            <div className="truncate text-lg font-bold text-white lg:text-2xl">{alert.place}</div>
            <div className="text-xs text-slate-300 lg:mt-1 lg:text-sm">
              {alert.kind === 'eew' ? `${intensityText}程度の強い揺れに警戒` : `${intensityText}を観測`}
            </div>
            <div className="text-xs text-slate-400 tabular-nums lg:mt-1 lg:text-sm">
              M{alert.magnitude?.toFixed(1) ?? '-'} ・ 深さ {formatDepth(alert.depthKm)}
            </div>
          </div>
        </div>
        <footer className="flex justify-end gap-2 border-t border-slate-800 px-3 py-1 lg:px-4 lg:py-2">
          <button type="button" onClick={stopAlert} className="rounded bg-slate-800 px-2.5 py-0.5 text-xs text-slate-200 hover:bg-slate-700 lg:px-3 lg:py-1 lg:text-sm">
            音を止める
          </button>
          <button
            type="button"
            onClick={() => {
              stopAlert();
              dismiss();
            }}
            className="rounded bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-900 hover:bg-white lg:px-3 lg:py-1 lg:text-sm"
          >
            閉じる
          </button>
        </footer>
      </section>
    </div>
  );
}
