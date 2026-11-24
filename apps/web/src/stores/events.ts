// イベントストア。eventKey 単位で続報を集約し、React には useSyncExternalStore で渡す。

import type { AreaWarning, EewEvent, HazardEvent, NewsEvent, QuakeEvent, RiverFlood, TsunamiEvent } from '@hazard/shared';
import { useSyncExternalStore } from 'react';

export type ConnState = 'connecting' | 'open' | 'closed' | 'error';

/** 気象警報・注意報と河川の氾濫の情報（発表中のもの） */
export interface WeatherWarnings {
  source: 'jma' | 'demo';
  /** 気象庁のデータの更新時刻 */
  updatedAt: string;
  areas: AreaWarning[];
  rivers: RiverFlood[];
}

export interface EventState {
  quakes: QuakeEvent[];
  eews: EewEvent[];
  tsunami: TsunamiEvent | null;
  news: NewsEvent[];
  /** 気象庁から取得した最新の警報。デモ中も裏で更新し続ける */
  weatherLive: WeatherWarnings | null;
  /** デモの警報。あれば weatherLive より優先して表示する */
  weatherDemo: WeatherWarnings | null;
  conn: Record<'p2p' | 'wolfx' | 'jma' | 'news', ConnState>;
  selectedKey: string | null;
}

const MAX_QUAKES = 50;

let state: EventState = {
  quakes: [],
  eews: [],
  tsunami: null,
  news: [],
  weatherLive: null,
  weatherDemo: null,
  conn: { p2p: 'connecting', wolfx: 'connecting', jma: 'connecting', news: 'connecting' },
  selectedKey: null,
};

const listeners = new Set<() => void>();

function set(next: Partial<EventState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function byNewest<T extends { originTime?: string; issuedAt: string }>(a: T, b: T) {
  return (b.originTime ?? b.issuedAt).localeCompare(a.originTime ?? a.issuedAt);
}

function mergeQuake(prev: QuakeEvent | undefined, next: QuakeEvent): QuakeEvent {
  if (!prev) return next;
  if (prev.issuedAt > next.issuedAt) return prev;
  // 震源のみの情報（destination）で震度が消えないよう、欠けている項目は前報から引き継ぐ
  return {
    ...next,
    hypocenter: next.hypocenter ?? prev.hypocenter,
    maxIntensity: next.maxIntensity ?? prev.maxIntensity,
    severity: Math.max(next.severity, prev.severity) as QuakeEvent['severity'],
    points: next.points.length ? next.points : prev.points,
    title: next.hypocenter || !prev.hypocenter ? next.title : prev.title,
  };
}

export function ingest(e: HazardEvent) {
  switch (e.kind) {
    case 'quake': {
      const prev = state.quakes.find((q) => q.eventKey === e.eventKey);
      const merged = mergeQuake(prev, e);
      const quakes = [merged, ...state.quakes.filter((q) => q.eventKey !== e.eventKey)].sort(byNewest).slice(0, MAX_QUAKES);
      set({ quakes });
      break;
    }
    case 'eew': {
      const prev = state.eews.find((q) => q.eventKey === e.eventKey);
      if (prev && prev.revision > e.revision) return;
      // 同じ版数なら警報情報を持つ方を優先（P2P は警報、Wolfx は予報も含む）
      if (prev && prev.revision === e.revision && prev.isWarning && !e.isWarning) return;
      const eews = [e, ...state.eews.filter((q) => q.eventKey !== e.eventKey)].sort(byNewest).slice(0, 10);
      set({ eews });
      break;
    }
    case 'tsunami':
      if (state.tsunami && state.tsunami.issuedAt > e.issuedAt) return;
      set({ tsunami: e });
      break;
    case 'news':
      break;
  }
}

export function setNews(news: NewsEvent[]) {
  set({ news });
}

export function setWeather(weather: WeatherWarnings) {
  if (weather.source === 'demo') set({ weatherDemo: weather });
  else set({ weatherLive: weather });
}

/** 表示する警報（デモがあればデモ） */
export const selectWeather = (s: EventState) => s.weatherDemo ?? s.weatherLive;

export function setConn(source: keyof EventState['conn'], s: ConnState) {
  if (state.conn[source] === s) return;
  set({ conn: { ...state.conn, [source]: s } });
}

export function select(eventKey: string | null) {
  set({ selectedKey: eventKey });
}

export function clearDemo() {
  set({
    quakes: state.quakes.filter((q) => q.source !== 'demo'),
    eews: state.eews.filter((q) => q.source !== 'demo'),
    tsunami: state.tsunami?.source === 'demo' ? null : state.tsunami,
    weatherDemo: null,
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useEvents<T>(selector: (s: EventState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

/** 発生から一定時間内の緊急地震速報を「発表中」とみなす */
export const EEW_ACTIVE_MS = 3 * 60 * 1000;

export function isEewActive(e: EewEvent, now = Date.now()) {
  return e.status !== 'cancelled' && now - Date.parse(e.originTime) < EEW_ACTIVE_MS;
}
