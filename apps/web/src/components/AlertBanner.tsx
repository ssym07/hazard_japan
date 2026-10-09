import { INTENSITY_LABEL, type EewEvent, type QuakeEvent, type TsunamiEvent } from '@hazard/shared';

/** 速報バナーを出す地震の有効時間 */
const QUAKE_ALERT_MS = 15 * 60 * 1000;

interface Alert {
  key: string;
  level: 'critical' | 'warning';
  text: string;
}

export function collectAlerts(eews: EewEvent[], quakes: QuakeEvent[], tsunami: TsunamiEvent | null, now: number): Alert[] {
  const alerts: Alert[] = [];
  for (const e of eews) {
    if (e.severity < 1) continue;
    alerts.push({
      key: e.eventKey,
      level: e.isWarning ? 'critical' : 'warning',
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
      text: `${tsunami.source === 'demo' ? '[デモ] ' : ''}${top} 発表中 ／ ${tsunami.areas.slice(0, 6).map((a) => a.name).join('・')}`,
    });
  }
  const q = quakes[0];
  if (q && q.severity >= 2 && now - Date.parse(q.originTime) < QUAKE_ALERT_MS) {
    alerts.push({
      key: q.eventKey,
      level: q.severity >= 3 ? 'critical' : 'warning',
      text: `${q.source === 'demo' ? '[デモ] ' : ''}最大震度${q.maxIntensity ? INTENSITY_LABEL[q.maxIntensity] : ''}を観測 ${q.hypocenter?.name ?? ''}`,
    });
  }
  return alerts;
}

export function AlertBanner({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) return null;
  return (
    <div role="alert" className="space-y-px">
      {alerts.map((a) => (
        <div
          key={a.key}
          className={`px-4 py-2 text-sm font-bold sm:text-base ${a.level === 'critical' ? 'alert-critical bg-red-700/85 text-white backdrop-blur-2xl' : 'bg-amber-500/85 text-black backdrop-blur-2xl'}`}
        >
          ⚠ {a.text}
        </div>
      ))}
    </div>
  );
}
