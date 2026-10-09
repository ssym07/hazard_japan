// P2P地震情報 JSON API v2 → 共通イベント型
// 仕様: https://www.p2pquake.net/develop/json_api_v2/

import { INTENSITY_LABEL } from '../intensity';
import { eewSeverity, quakeSeverity, tsunamiSeverity } from '../severity';
import { jstToISO, nowISO } from '../time';
import type {
  DomesticTsunami,
  EewEvent,
  HazardEvent,
  Hypocenter,
  Intensity,
  IntensityRange,
  QuakeEvent,
  QuakePhase,
  TsunamiEvent,
  TsunamiGrade,
} from '../types';

interface P2PHypocenter {
  name?: string;
  latitude?: number;
  longitude?: number;
  depth?: number;
  magnitude?: number;
}

interface P2PQuake {
  id: string;
  code: 551;
  issue: { time: string; type: string };
  earthquake: {
    time: string;
    hypocenter?: P2PHypocenter;
    maxScale?: number;
    domesticTsunami?: string;
  };
  points?: { pref: string; addr: string; isArea: boolean; scale: number }[];
}

interface P2PTsunami {
  id: string;
  code: 552;
  cancelled: boolean;
  issue: { time: string };
  areas?: {
    grade: string;
    immediate: boolean;
    name: string;
    firstHeight?: { arrivalTime?: string; condition?: string };
    maxHeight?: { description?: string };
  }[];
}

interface P2PEewArea {
  pref: string;
  name: string;
  scaleFrom: number;
  scaleTo: number;
  kindCode?: string;
  arrivalTime?: string | null;
}

interface P2PEew {
  id: string;
  code: 556;
  test?: boolean;
  cancelled: boolean;
  issue: { time: string; eventId: string; serial: string };
  earthquake?: { originTime: string; condition?: string; hypocenter?: P2PHypocenter };
  areas?: P2PEewArea[];
}

const SCALE: Record<number, Intensity> = {
  10: '1',
  20: '2',
  30: '3',
  40: '4',
  45: '5-',
  46: '5-?',
  50: '5+',
  55: '6-',
  60: '6+',
  70: '7',
};

export function p2pScale(n: number | undefined): Intensity | null {
  return n == null ? null : (SCALE[Math.trunc(n)] ?? null);
}

function hypocenter(h: P2PHypocenter | undefined): Hypocenter | null {
  if (!h || h.latitude == null || h.longitude == null || h.latitude <= -200 || h.longitude <= -200) return null;
  return {
    name: h.name ?? '',
    position: { lat: h.latitude, lng: h.longitude },
    depthKm: h.depth == null || h.depth < 0 ? null : Math.trunc(h.depth),
    magnitude: h.magnitude == null || h.magnitude < 0 ? null : h.magnitude,
  };
}

const PHASE: Record<string, QuakePhase> = {
  ScalePrompt: 'scale-prompt',
  Destination: 'destination',
  ScaleAndDestination: 'scale-destination',
  DetailScale: 'detail',
  Foreign: 'foreign',
};

const DOMESTIC_TSUNAMI: Record<string, DomesticTsunami> = {
  None: 'none',
  Checking: 'checking',
  NonEffective: 'nonEffective',
  Watch: 'watch',
  Warning: 'warning',
};

/** 震度速報と震源情報は別 id で届くため、発生時刻（分単位）で続報をまとめる */
export function quakeEventKey(originTime: string): string {
  return `quake:${originTime.slice(0, 16)}`;
}

function quake(r: P2PQuake, receivedAt: string): QuakeEvent {
  const originTime = jstToISO(r.earthquake.time);
  const hypo = hypocenter(r.earthquake.hypocenter);
  const maxIntensity = p2pScale(r.earthquake.maxScale);
  const phase = PHASE[r.issue.type] ?? 'other';
  const maxLabel = maxIntensity ? `最大震度${INTENSITY_LABEL[maxIntensity]}` : '';
  const title = hypo
    ? [hypo.name, hypo.magnitude != null ? `M${hypo.magnitude.toFixed(1)}` : '', maxLabel].filter(Boolean).join(' ')
    : `震度速報 ${maxLabel}`;
  return {
    kind: 'quake',
    id: `p2p:${r.id}`,
    eventKey: quakeEventKey(originTime),
    revision: 0,
    source: 'p2p',
    status: 'actual',
    issuedAt: jstToISO(r.issue.time),
    receivedAt,
    severity: quakeSeverity(maxIntensity),
    title,
    phase,
    originTime,
    hypocenter: hypo,
    maxIntensity,
    tsunami: DOMESTIC_TSUNAMI[r.earthquake.domesticTsunami ?? ''] ?? 'unknown',
    points: (r.points ?? []).flatMap((p) => {
      const intensity = p2pScale(p.scale);
      return intensity ? [{ pref: p.pref, name: p.addr, isArea: p.isArea, intensity }] : [];
    }),
  };
}

const GRADE: Record<string, TsunamiGrade> = {
  MajorWarning: 'major-warning',
  Warning: 'warning',
  Watch: 'advisory',
};

function tsunami(r: P2PTsunami, receivedAt: string): TsunamiEvent {
  const areas = (r.areas ?? []).map((a) => {
    const cond = a.firstHeight?.condition ?? '';
    const firstArrival = cond.includes('到達') ? 'arrived' : cond.includes('ただちに') ? 'soon' : a.firstHeight?.arrivalTime ? jstToISO(a.firstHeight.arrivalTime) : undefined;
    return {
      name: a.name,
      grade: GRADE[a.grade] ?? 'forecast',
      immediate: a.immediate,
      firstArrival,
      maxHeight: a.maxHeight?.description,
    } as const;
  });
  const severity = r.cancelled ? 0 : tsunamiSeverity(areas.map((a) => a.grade));
  return {
    kind: 'tsunami',
    id: `p2p:${r.id}`,
    eventKey: 'tsunami:current',
    revision: 0,
    source: 'p2p',
    status: r.cancelled ? 'cancelled' : 'actual',
    issuedAt: jstToISO(r.issue.time),
    receivedAt,
    severity,
    title: r.cancelled ? '津波予報 解除' : `津波予報 ${areas.length}区域`,
    cancelled: r.cancelled,
    areas,
  };
}

function range(from: number, to: number): IntensityRange | null {
  const f = p2pScale(from);
  if (!f) return null;
  if (Math.trunc(to) === 99) return { from: f, to: 'over' };
  return { from: f, to: p2pScale(to) ?? f };
}

function eew(r: P2PEew, receivedAt: string): EewEvent {
  const hypo = hypocenter(r.earthquake?.hypocenter);
  const warnAreas = (r.areas ?? []).map((a) => ({
    name: a.name,
    intensity: range(a.scaleFrom, a.scaleTo),
    arrivalTime: a.arrivalTime ? jstToISO(a.arrivalTime) : undefined,
    arrived: a.kindCode === '11',
  }));
  // 予測震度の下限が最も大きい地域の震度幅を、全体の最大予測震度とする
  const top = (r.areas ?? []).reduce<P2PEewArea | null>((acc, a) => (!acc || a.scaleFrom > acc.scaleFrom ? a : acc), null);
  const maxIntensity = top ? range(top.scaleFrom, top.scaleTo) : null;
  return {
    kind: 'eew',
    id: `p2p:${r.id}`,
    eventKey: `eew:${r.issue.eventId}`,
    revision: Number(r.issue.serial) || 0,
    source: 'p2p',
    status: r.cancelled ? 'cancelled' : r.test ? 'training' : 'actual',
    issuedAt: jstToISO(r.issue.time),
    receivedAt,
    severity: r.cancelled ? 0 : eewSeverity(true, maxIntensity),
    title: `緊急地震速報（警報）${hypo ? ' ' + hypo.name : ''}`,
    eventId: r.issue.eventId,
    isWarning: true,
    isFinal: false,
    isAssumption: r.earthquake?.condition === '仮定震源要素',
    originTime: r.earthquake ? jstToISO(r.earthquake.originTime) : jstToISO(r.issue.time),
    hypocenter: hypo,
    maxIntensity,
    warnAreas,
  };
}

/** P2P の 1 メッセージを変換する。対象外のコード（555 ピア分布など）は null */
export function fromP2P(raw: unknown, receivedAt: string = nowISO()): HazardEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { code?: number; id?: string; _id?: string };
  // WebSocket では id の代わりに _id が来る場合がある
  const withId = { ...r, id: r.id ?? r._id ?? `${r.code}:${receivedAt}` };
  switch (r.code) {
    case 551:
      return quake(withId as P2PQuake, receivedAt);
    case 552:
      return tsunami(withId as P2PTsunami, receivedAt);
    case 556:
      return eew(withId as P2PEew, receivedAt);
    default:
      return null;
  }
}
