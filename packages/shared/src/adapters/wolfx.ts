// Wolfx API 緊急地震速報 (jma_eew) → 共通イベント型
// https://wolfx.jp/apidoc

import { parseIntensity } from '../intensity';
import { eewSeverity } from '../severity';
import { jstToISO, nowISO } from '../time';
import type { EewEvent, IntensityRange } from '../types';

interface WolfxEew {
  type?: string;
  Title?: string;
  EventID: string;
  Serial: number;
  AnnouncedTime: string;
  OriginTime: string;
  Hypocenter: string;
  Latitude: number;
  Longitude: number;
  Magnitude?: number;
  Depth?: number;
  MaxIntensity?: string;
  WarnArea?: { Chiiki: string; Shindo1?: string; Shindo2?: string; Time?: string; Arrive?: boolean }[];
  isTraining?: boolean;
  isAssumption?: boolean;
  isWarn?: boolean;
  isFinal?: boolean;
  isCancel?: boolean;
}

function range(from?: string, to?: string): IntensityRange | null {
  const f = parseIntensity(from);
  if (!f) return null;
  if (to?.includes('以上')) return { from: f, to: 'over' };
  return { from: f, to: parseIntensity(to) ?? f };
}

/** WebSocket のハートビート等、緊急地震速報以外は null */
export function fromWolfxEew(raw: unknown, receivedAt: string = nowISO()): EewEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as WolfxEew;
  if (r.type && r.type !== 'jma_eew') return null;
  if (!r.EventID) return null;

  const isWarning = !!r.isWarn;
  const maxIntensity = range(r.MaxIntensity, r.MaxIntensity);
  return {
    kind: 'eew',
    id: `wolfx:${r.EventID}:${r.Serial}`,
    eventKey: `eew:${r.EventID}`,
    revision: r.Serial,
    source: 'wolfx',
    status: r.isCancel ? 'cancelled' : r.isTraining ? 'training' : 'actual',
    issuedAt: jstToISO(r.AnnouncedTime),
    receivedAt,
    severity: r.isCancel ? 0 : eewSeverity(isWarning, maxIntensity),
    title: `緊急地震速報（${isWarning ? '警報' : '予報'}）${r.Hypocenter ? ' ' + r.Hypocenter : ''}`,
    eventId: r.EventID,
    isWarning,
    isFinal: !!r.isFinal,
    isAssumption: !!r.isAssumption,
    originTime: jstToISO(r.OriginTime),
    hypocenter: r.Latitude && r.Longitude
      ? {
          name: r.Hypocenter,
          position: { lat: r.Latitude, lng: r.Longitude },
          depthKm: r.Depth ?? null,
          magnitude: r.Magnitude ?? null,
        }
      : null,
    maxIntensity,
    warnAreas: (r.WarnArea ?? []).map((a) => ({
      name: a.Chiiki,
      intensity: range(a.Shindo1, a.Shindo2),
      arrivalTime: a.Time ? jstToISO(a.Time) : undefined,
      arrived: !!a.Arrive,
    })),
  };
}
