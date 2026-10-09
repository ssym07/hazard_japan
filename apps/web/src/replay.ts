// 緊急地震速報の訓練リプレイ。data/eew-scenarios.json の架空シナリオを、実際の時間間隔で流す。
// 各報は Wolfx の電文形式に組み立てて fromWolfxEew に通すので、本番と同じ変換経路を確認できる。

import { fromWolfxEew, jstToISO, parseIntensity, quakeEventKey, quakeSeverity, type DomesticTsunami, type QuakeEvent } from '@hazard/shared';
import { useSyncExternalStore } from 'react';
import scenariosJson from '../../../data/eew-scenarios.json';
import { clearDemo, ingest } from './stores/events';

interface ScenarioArea {
  name: string;
  from: string;
  to: string;
}

interface ScenarioReport {
  /** 地震発生からの秒数 */
  t: number;
  magnitude: number;
  maxInt: string;
  isWarn: boolean;
  isFinal?: boolean;
  warnAreas: ScenarioArea[];
}

export interface Scenario {
  id: string;
  title: string;
  description: string;
  hypocenter: { name: string; lat: number; lng: number; depth: number };
  reports: ScenarioReport[];
  /** 最終報のあとに届く震度情報 */
  quake?: { t: number; maxInt: string; tsunami: DomesticTsunami };
}

export const scenarios = scenariosJson as Scenario[];

/** Wolfx と同じ "YYYY/MM/DD HH:mm:ss"（JST）形式 */
function jst(ms: number): string {
  const d = new Date(ms + 9 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

/** 地域名から都道府県名を推定する（北海道の地域名は「〇〇地方」なので北海道とみなす） */
function prefOf(area: string): string {
  return area.match(/^(.+?[都府県])/)?.[1] ?? (area.startsWith('北海道') || area.includes('地方') ? '北海道' : area);
}

// --- 再生状態（ヘッダーのボタン表示用） ---

interface ReplayState {
  scenarioId: string | null;
  startedAt: number | null;
}

let state: ReplayState = { scenarioId: null, startedAt: null };
const listeners = new Set<() => void>();
let timers: ReturnType<typeof setTimeout>[] = [];

function setState(next: ReplayState) {
  state = next;
  listeners.forEach((l) => l());
}

export function useReplay(): ReplayState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function stopReplay() {
  timers.forEach(clearTimeout);
  timers = [];
  clearDemo();
  setState({ scenarioId: null, startedAt: null });
}

export function startReplay(id: string) {
  const sc = scenarios.find((s) => s.id === id);
  if (!sc) return;
  stopReplay();

  // 地震発生を「今」とし、各報を発生からの秒数どおりに流す
  const origin = Date.now();
  const eventId = `replay-${sc.id}-${origin}`;
  const { hypocenter: h } = sc;

  sc.reports.forEach((r, i) => {
    timers.push(
      setTimeout(() => {
        const raw = {
          type: 'jma_eew',
          Title: `緊急地震速報（${r.isWarn ? '警報' : '予報'}）`,
          EventID: eventId,
          Serial: i + 1,
          AnnouncedTime: jst(origin + r.t * 1000),
          OriginTime: jst(origin),
          Hypocenter: h.name,
          Latitude: h.lat,
          Longitude: h.lng,
          Magnitude: r.magnitude,
          Depth: h.depth,
          MaxIntensity: r.maxInt,
          WarnArea: r.warnAreas.map((a) => ({ Chiiki: a.name, Shindo1: a.from, Shindo2: a.to, Arrive: false })),
          isTraining: true,
          isAssumption: false,
          isWarn: r.isWarn,
          isFinal: !!r.isFinal,
          isCancel: false,
        };
        const e = fromWolfxEew(raw);
        if (e) ingest({ ...e, source: 'demo' });
      }, r.t * 1000),
    );
  });

  const q = sc.quake;
  if (q) {
    const last = sc.reports[sc.reports.length - 1]!;
    timers.push(
      setTimeout(() => {
        const maxIntensity = parseIntensity(q.maxInt);
        const originTime = jstToISO(jst(origin));
        const quake: QuakeEvent = {
          kind: 'quake',
          id: `${eventId}:quake`,
          eventKey: quakeEventKey(originTime),
          revision: 0,
          source: 'demo',
          status: 'training',
          issuedAt: new Date().toISOString(),
          receivedAt: new Date().toISOString(),
          severity: quakeSeverity(maxIntensity),
          title: `${h.name} M${last.magnitude.toFixed(1)}`,
          phase: 'scale-destination',
          originTime,
          hypocenter: { name: h.name, position: { lat: h.lat, lng: h.lng }, depthKm: h.depth, magnitude: last.magnitude },
          maxIntensity,
          tsunami: q.tsunami,
          points: last.warnAreas.flatMap((a) => {
            const intensity = parseIntensity(a.to);
            return intensity ? [{ pref: prefOf(a.name), name: a.name, isArea: true, intensity }] : [];
          }),
        };
        ingest(quake);
      }, q.t * 1000),
    );
  }

  setState({ scenarioId: sc.id, startedAt: origin });
}
