// 緊急地震速報の訓練リプレイ。data/eew-scenarios.json の架空シナリオを、実際の時間間隔で流す。
// 各報は Wolfx の電文形式に組み立てて fromWolfxEew に通すので、本番と同じ変換経路を確認できる。
//
// 地域ごとの震度は、シナリオの震源・規模から簡易な距離減衰式で見積もる。
// これは訓練用の架空データを作るためだけのもので、実際の予報・観測値ではない。

import { fromP2P, fromWolfxEew, jstToISO, parseIntensity, quakeEventKey, quakeSeverity, type DomesticTsunami, type QuakeEvent } from '@hazard/shared';
import { useSyncExternalStore } from 'react';
import scenariosJson from '../../../data/eew-scenarios.json';
import { labelPoint, loadAreaIndex } from './map/areaGeometry';
import { clearDemo, ingest } from './stores/events';

interface ScenarioReport {
  /** 地震発生からの秒数 */
  t: number;
  magnitude: number;
  isWarn: boolean;
  isFinal?: boolean;
}

export interface Scenario {
  id: string;
  title: string;
  description: string;
  hypocenter: { name: string; lat: number; lng: number; depth: number };
  reports: ScenarioReport[];
  /** 最終報のあとに届く震度情報 */
  quake?: { t: number; tsunami: DomesticTsunami };
  /** 津波警報・注意報 */
  tsunami?: { t: number; areas: ScenarioTsunamiArea[] };
}

interface ScenarioTsunamiArea {
  /** 津波予報区の名前 */
  name: string;
  /** P2P地震情報の表記 */
  grade: 'MajorWarning' | 'Warning' | 'Watch';
  /** 予想される高さ（"３ｍ" など、P2P地震情報と同じ全角表記） */
  height: string;
  /** 地震発生から第1波の到達までの分数。省略すると「ただちに来襲」 */
  arrivalMin?: number;
}

export const scenarios = scenariosJson as Scenario[];

// --- 訓練用の震度の見積もり ---

/** 計測震度相当の値 → 震度階級（Wolfx の表記） */
const CLASSES: [number, string][] = [
  [6.5, '7'],
  [6.0, '6強'],
  [5.5, '6弱'],
  [5.0, '5強'],
  [4.5, '5弱'],
  [3.5, '4'],
  [2.5, '3'],
  [1.5, '2'],
  [0.5, '1'],
];

/** 警報の対象とする最小の震度階級 */
const WARN_MIN = '4';

interface AreaEstimate {
  name: string;
  /** 震度階級（Wolfx の表記） */
  shindo: string;
  /** CLASSES の並びでの強さ（大きいほど強い） */
  rank: number;
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** 各地域の中心までの震源距離から震度を見積もる: I = 3.7 + M - 3 log10(R) */
async function estimateAreas(sc: Scenario, magnitude: number): Promise<AreaEstimate[]> {
  const { byCode } = await loadAreaIndex();
  const { lat, lng, depth } = sc.hypocenter;
  const out: AreaEstimate[] = [];
  for (const f of byCode.values()) {
    const [aLng, aLat] = labelPoint(f.geometry);
    const r = Math.hypot(distanceKm(lat, lng, aLat, aLng), depth);
    const i = 3.7 + magnitude - 3 * Math.log10(Math.max(r, 10));
    const idx = CLASSES.findIndex(([min]) => i >= min);
    if (idx >= 0) out.push({ name: f.properties.name, shindo: CLASSES[idx]![1], rank: CLASSES.length - idx });
  }
  return out.sort((a, b) => b.rank - a.rank);
}

const warnRank = CLASSES.length - CLASSES.findIndex(([, s]) => s === WARN_MIN);

// --- 電文の組み立て ---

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
/** 再生の世代。古い再生の非同期処理が後から動かないようにする */
let generation = 0;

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
  generation++;
  timers.forEach(clearTimeout);
  timers = [];
  clearDemo();
  setState({ scenarioId: null, startedAt: null });
}

export async function startReplay(id: string) {
  const sc = scenarios.find((s) => s.id === id);
  if (!sc) return;
  stopReplay();
  const gen = generation;

  // 各報と震度情報の地域別震度を先に見積もっておく
  const last = sc.reports[sc.reports.length - 1]!;
  const [perReport, final] = await Promise.all([Promise.all(sc.reports.map((r) => estimateAreas(sc, r.magnitude))), estimateAreas(sc, last.magnitude)]);
  if (gen !== generation) return;

  // 地震発生を「今」とし、各報を発生からの秒数どおりに流す
  const origin = Date.now();
  const eventId = `replay-${sc.id}-${origin}`;
  const { hypocenter: h } = sc;

  sc.reports.forEach((r, i) => {
    const areas = perReport[i]!;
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
          MaxIntensity: areas[0]?.shindo ?? '1',
          // 警報は震度4以上が見込まれる地域を対象にする。予報には地域を含めない
          WarnArea: r.isWarn
            ? areas.filter((a) => a.rank >= warnRank).map((a) => ({ Chiiki: a.name, Shindo1: a.shindo, Shindo2: a.shindo, Arrive: false }))
            : [],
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
    timers.push(
      setTimeout(() => {
        const maxIntensity = parseIntensity(final[0]?.shindo);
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
          // 震度1以上の全地域
          points: final.flatMap((a) => {
            const intensity = parseIntensity(a.shindo);
            return intensity ? [{ pref: prefOf(a.name), name: a.name, isArea: true, intensity }] : [];
          }),
        };
        ingest(quake);
      }, q.t * 1000),
    );
  }

  // 津波警報・注意報は P2P地震情報の電文形式に組み立てて fromP2P に通す
  const ts = sc.tsunami;
  if (ts) {
    timers.push(
      setTimeout(() => {
        const raw = {
          code: 552,
          id: `${eventId}:tsunami`,
          cancelled: false,
          issue: { time: jst(origin + ts.t * 1000) },
          areas: ts.areas.map((a) => ({
            grade: a.grade,
            immediate: a.arrivalMin == null,
            name: a.name,
            firstHeight: a.arrivalMin == null ? { condition: 'ただちに津波来襲と予測' } : { arrivalTime: jst(origin + a.arrivalMin * 60_000) },
            maxHeight: { description: a.height },
          })),
        };
        const e = fromP2P(raw);
        if (e) ingest({ ...e, source: 'demo', status: 'training' });
      }, ts.t * 1000),
    );
  }

  setState({ scenarioId: sc.id, startedAt: origin });
}
