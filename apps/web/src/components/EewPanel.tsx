import { formatIntensityRange, type EewEvent } from '@hazard/shared';
import { formatAgo } from '../format';
import { useNow } from '../hooks/useNow';

export function EewPanel({ eews, className = '' }: { eews: EewEvent[]; className?: string }) {
  const now = useNow(1000);
  if (eews.length === 0) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {eews.map((e) => (
        <section
          key={e.eventKey}
          className={`rounded-lg border-2 p-2 backdrop-blur lg:p-3 ${e.isWarning ? 'border-red-500 bg-red-950/80' : 'border-amber-500 bg-amber-950/60'}`}
        >
          <div className="flex items-center justify-between text-xs">
            <span className={`font-bold ${e.isWarning ? 'text-red-300' : 'text-amber-300'}`}>
              {e.source === 'demo' && '[デモ] '}
              緊急地震速報（{e.isWarning ? '警報' : '予報'}）{e.status === 'cancelled' && ' 取消'}
            </span>
            <span className="text-slate-400">
              第{e.revision}報{e.isFinal && '（最終）'} ・ {formatAgo(e.originTime, now)}
            </span>
          </div>
          <div className="mt-1 text-base font-bold lg:text-lg">{e.hypocenter?.name ?? '震源不明'}</div>
          <div className="text-sm text-slate-300">
            最大予測震度 <span className="font-bold text-white">{formatIntensityRange(e.maxIntensity)}</span>
            {e.hypocenter?.magnitude != null && ` ・ M${e.hypocenter.magnitude.toFixed(1)}`}
            {e.hypocenter?.depthKm != null && ` ・ 深さ${e.hypocenter.depthKm}km`}
            {e.isAssumption && ' ・ 仮定震源'}
          </div>
          {e.warnAreas.length > 0 && (
            // スマホでは地図に重ねるので、警報地域は 2 行までに抑える
            <div className="mt-2 text-xs text-slate-300 max-lg:line-clamp-2">
              <span className="text-slate-500">強い揺れに警戒: </span>
              {e.warnAreas.map((a) => a.name).join('、')}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
