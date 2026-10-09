// 画面確認用の架空イベント。実在の発表ではない。

import { quakeEventKey, type EewEvent, type QuakeEvent, type TsunamiEvent } from '@hazard/shared';
import { ingest } from './stores/events';

function iso(offsetSec: number) {
  // JST 表記に揃える
  const d = new Date(Date.now() + offsetSec * 1000 + 9 * 3600 * 1000);
  return d.toISOString().replace(/\.\d+Z$/, '+09:00');
}

export function injectDemo() {
  const origin = iso(-40);
  const hypocenter = { name: '駿河湾', position: { lat: 34.8, lng: 138.5 }, depthKm: 20, magnitude: 6.8 };
  const base = { source: 'demo', status: 'training', receivedAt: iso(0) } as const;

  const eew: EewEvent = {
    ...base,
    kind: 'eew',
    id: 'demo:eew',
    eventKey: 'eew:demo',
    revision: 5,
    issuedAt: iso(-30),
    severity: 3,
    title: '緊急地震速報（警報） 駿河湾',
    eventId: 'demo',
    isWarning: true,
    isFinal: false,
    isAssumption: false,
    originTime: origin,
    hypocenter,
    maxIntensity: { from: '6-', to: '6+' },
    warnAreas: ['静岡県中部', '静岡県東部', '静岡県西部', '山梨県中・西部', '神奈川県西部'].map((name) => ({
      name,
      intensity: { from: '5+', to: '6-' },
      arrived: true,
    })),
  };

  const quake: QuakeEvent = {
    ...base,
    kind: 'quake',
    id: 'demo:quake',
    eventKey: quakeEventKey(origin),
    revision: 0,
    issuedAt: iso(-5),
    severity: 3,
    title: '駿河湾 M6.8 最大震度6弱',
    phase: 'scale-destination',
    originTime: origin,
    hypocenter,
    maxIntensity: '6-',
    tsunami: 'watch',
    points: [
      { pref: '静岡県', name: '静岡県中部', isArea: true, intensity: '6-' },
      { pref: '静岡県', name: '静岡県東部', isArea: true, intensity: '5+' },
      { pref: '山梨県', name: '山梨県中・西部', isArea: true, intensity: '5-' },
      { pref: '神奈川県', name: '神奈川県西部', isArea: true, intensity: '4' },
      { pref: '東京都', name: '東京都23区', isArea: true, intensity: '3' },
    ],
  };

  const tsunami: TsunamiEvent = {
    ...base,
    kind: 'tsunami',
    id: 'demo:tsunami',
    eventKey: 'tsunami:current',
    revision: 0,
    issuedAt: iso(0),
    severity: 3,
    title: '津波予報',
    cancelled: false,
    areas: [
      { name: '静岡県', grade: 'warning', immediate: true, firstArrival: 'soon', maxHeight: '３ｍ' },
      { name: '伊豆諸島', grade: 'advisory', immediate: false, firstArrival: iso(1200), maxHeight: '１ｍ' },
      { name: '愛知県外海', grade: 'advisory', immediate: false, firstArrival: iso(900), maxHeight: '１ｍ' },
    ],
  };

  ingest(eew);
  ingest(quake);
  ingest(tsunami);
}
