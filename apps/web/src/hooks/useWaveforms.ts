// EarthScope (旧 IRIS) FDSN dataselect から地震波形を定期取得する。
// 全観測点を 1 回の POST でまとめて取得し、直近 WINDOW_MS 分だけ保持する。

import { parseMiniseed, type MseedRecord } from '@hazard/shared';
import { useEffect, useRef, useState } from 'react';
import stationsJson from '../../../../data/seismic-stations.json';

export interface SeismicStation {
  net: string;
  sta: string;
  /** 空文字はロケーションコードなし（"--" で問い合わせる） */
  loc: string;
  cha: string;
  name: string;
  pref: string;
  lat: number;
  lng: number;
  note: string;
}

export const seismicStations = stationsJson as SeismicStation[];

export const stationId = (s: SeismicStation) => `${s.net}.${s.sta}.${s.loc}.${s.cha}`;

const DATASELECT = 'https://service.earthscope.org/fdsnws/dataselect/1/query';
export const WINDOW_MS = 120_000;
const POLL_MS = 10_000;
/** 取得済みの末尾から少し重ねて問い合わせ、取りこぼしを防ぐ */
const OVERLAP_MS = 2_000;

const fdsnTime = (ms: number) => new Date(ms).toISOString().slice(0, 19);
const recordEnd = (r: MseedRecord) => r.startMs + (r.samples.length / r.sampleRate) * 1000;

export type WaveformStatus = 'loading' | 'ok' | 'error';

export function useWaveforms(stations: SeismicStation[]) {
  const buffers = useRef(new Map<string, MseedRecord[]>());
  const [version, setVersion] = useState(0);
  const [status, setStatus] = useState<WaveformStatus>('loading');
  const [latestMs, setLatestMs] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    const poll = async () => {
      if (inFlight || document.hidden) return;
      inFlight = true;
      try {
        const now = Date.now();
        const lines = stations.map((s) => {
          const recs = buffers.current.get(stationId(s));
          const last = recs?.length ? recordEnd(recs[recs.length - 1]!) : null;
          const start = last ? last - OVERLAP_MS : now - WINDOW_MS - 30_000;
          return `${s.net} ${s.sta} ${s.loc || '--'} ${s.cha} ${fdsnTime(start)} ${fdsnTime(now)}`;
        });
        const res = await fetch(DATASELECT, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: lines.join('\n') });
        if (res.status !== 200 && res.status !== 204) throw new Error(`dataselect ${res.status}`);
        const records = res.status === 204 ? [] : parseMiniseed(await res.arrayBuffer());
        if (cancelled) return;

        const cutoff = Date.now() - WINDOW_MS - 30_000;
        let newest = 0;
        for (const r of records) {
          const list = buffers.current.get(r.id) ?? [];
          // 重ねて取得した分は同じ開始時刻のレコードとして届くので除外する
          if (!list.some((x) => x.startMs === r.startMs)) list.push(r);
          buffers.current.set(r.id, list);
        }
        for (const [id, list] of buffers.current) {
          const kept = list.filter((r) => recordEnd(r) > cutoff).sort((a, b) => a.startMs - b.startMs);
          buffers.current.set(id, kept);
          if (kept.length) newest = Math.max(newest, recordEnd(kept[kept.length - 1]!));
        }
        if (newest) setLatestMs(newest);
        setStatus('ok');
        setVersion((v) => v + 1);
      } catch {
        if (!cancelled) setStatus('error');
      } finally {
        inFlight = false;
      }
    };

    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [stations]);

  return { buffers: buffers.current, version, status, latestMs };
}
