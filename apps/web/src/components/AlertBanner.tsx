import { INTENSITY_LABEL, type EewEvent, type QuakeEvent, type TsunamiEvent } from '@hazard/shared';

/** 速報バナーを出す地震の有効時間 */
const QUAKE_ALERT_MS = 15 * 60 * 1000;

interface Alert {
  key: string;
  level: 'critical' | 'warning';
  text: string;
  /** スマホで 1 本の帯にまとめるときの短い表記 */
  short: string;
  demo: boolean;
}

export function collectAlerts(eews: EewEvent[], quakes: QuakeEvent[], tsunami: TsunamiEvent | null, now: number): Alert[] {
  const alerts: Alert[] = [];
  for (const e of eews) {
    if (e.severity < 1) continue;
    alerts.push({
      key: e.eventKey,
      level: e.isWarning ? 'critical' : 'warning',
      short: `緊急地震速報（${e.isWarning ? '警報' : '予報'}）${e.hypocenter?.name ?? ''}`,
      demo: e.source === 'demo',
      text: `${e.source === 'demo' ? '[デモ] ' : ''}緊急地震速報（${e.isWarning ? '警報' : '予報'}） ${e.hypocenter?.name ?? ''}${
        e.warnAreas.length ? ` ／ 強い揺れに警戒: ${e.warnAreas.slice(0, 6).map((a) => a.name).join('・')}` : ''
      }`,
    });
  }
  if (tsunami && !tsunami.cancelled && tsunami.severity >= 1) {
    const top = tsunami.areas.some((a) => a.grade === 'major-warning')
      ? '大津波警報'
      : tsunami.areas.some((a) => a.grade === 'warning')
        ? '津波警報'
        : '津波注意報';
    alerts.push({
      key: 'tsunami',
      level: tsunami.severity >= 3 ? 'critical' : 'warning',
      short: `${top} 発表中`,
      demo: tsunami.source === 'demo',
      text: `${tsunami.source === 'demo' ? '[デモ] ' : ''}${top} 発表中 ／ ${tsunami.areas.slice(0, 6).map((a) => a.name).join('・')}`,
    });
  }
  const q = quakes[0];
  if (q && q.severity >= 2 && now - Date.parse(q.originTime) < QUAKE_ALERT_MS) {
    alerts.push({
      key: q.eventKey,
      level: q.severity >= 3 ? 'critical' : 'warning',
      short: `最大震度${q.maxIntensity ? INTENSITY_LABEL[q.maxIntensity] : ''} ${q.hypocenter?.name ?? ''}`,
      demo: q.source === 'demo',
      text: `${q.source === 'demo' ? '[デモ] ' : ''}最大震度${q.maxIntensity ? INTENSITY_LABEL[q.maxIntensity] : ''}を観測 ${q.hypocenter?.name ?? ''}`,
    });
  }
  return alerts;
}

const LEVEL_CLASS: Record<Alert['level'], string> = {
  critical: 'alert-critical bg-red-700/85 text-white backdrop-blur-2xl',
  warning: 'bg-amber-500/85 text-black backdrop-blur-2xl',
};

/**
 * PC: 警報ごとに 1 本ずつ帯を出す。
 * スマホ: 地図を隠しすぎないよう、短い表記を「／」でつないだ 1 本の帯にまとめる（色は最も重い警報に合わせる）。
 * 詳しい内容は、地図に重ねた緊急地震速報・最新の地震の窓と津波情報に出ている。
 */
export function AlertBanner({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) return null;
  const level = alerts.some((a) => a.level === 'critical') ? 'critical' : 'warning';
  return (
    <div role="alert">
      <div className="space-y-px max-lg:hidden">
        {alerts.map((a) => (
          <div key={a.key} className={`px-4 py-2 text-base font-bold ${LEVEL_CLASS[a.level]}`}>
            ⚠ {a.text}
          </div>
        ))}
      </div>
      <div className={`line-clamp-2 px-3 py-1.5 text-sm font-bold lg:hidden ${LEVEL_CLASS[level]}`}>
        ⚠ {alerts.some((a) => a.demo) && '[デモ] '}
        {alerts.map((a) => a.short).join(' ／ ')}
      </div>
    </div>
  );
}
