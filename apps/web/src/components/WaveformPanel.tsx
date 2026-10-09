import type { MseedRecord } from '@hazard/shared';
import { useEffect, useRef } from 'react';
import { useNow } from '../hooks/useNow';
import { seismicStations, stationId, useWaveforms, WINDOW_MS, type SeismicStation } from '../hooks/useWaveforms';
import { Panel } from './Panel';

const ROW_H = 46;
/** 長周期のゆらぎを除くための移動平均の幅（秒）。簡易ハイパスフィルタとして使う */
const DETREND_SEC = 4;
/** 直近 RECENT_MS の最大振幅が、それ以前の区間の最大振幅の何倍を超えたら「揺れ」として強調するか */
const RECENT_MS = 10_000;
const ALERT_RATIO = 3;

interface Trace {
  t: Float64Array;
  v: Float32Array;
}

/** レコードを時系列に連結し、移動平均を差し引いた値を返す */
function buildTrace(records: MseedRecord[], from: number): Trace | null {
  const t: number[] = [];
  const v: number[] = [];
  for (const r of records) {
    const dt = 1000 / r.sampleRate;
    for (let i = 0; i < r.samples.length; i++) {
      const ts = r.startMs + i * dt;
      if (ts < from) continue;
      t.push(ts);
      v.push(r.samples[i]!);
    }
  }
  if (t.length < 2) return null;
  const rate = records[0]!.sampleRate;
  const half = Math.max(1, Math.round((DETREND_SEC * rate) / 2));
  const prefix = new Float64Array(v.length + 1);
  for (let i = 0; i < v.length; i++) prefix[i + 1] = prefix[i]! + v[i]!;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(v.length, i + half + 1);
    out[i] = v[i]! - (prefix[b]! - prefix[a]!) / (b - a);
  }
  return { t: Float64Array.from(t), v: out };
}

function drawPanel(canvas: HTMLCanvasElement, stations: SeismicStation[], buffers: Map<string, MseedRecord[]>, now: number) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const from = now - WINDOW_MS;
  const x = (ts: number) => ((ts - from) / WINDOW_MS) * w;

  // 30 秒ごとの目盛り
  ctx.strokeStyle = 'rgb(148 163 184 / 0.15)';
  ctx.fillStyle = 'rgb(148 163 184 / 0.6)';
  ctx.font = '10px system-ui, sans-serif';
  ctx.lineWidth = 1;
  for (let s = 0; s <= WINDOW_MS / 1000; s += 30) {
    const px = Math.round(x(now - s * 1000)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h - 12);
    ctx.stroke();
    // 両端の目盛りは文字が切れないよう内側に寄せる
    const atLeft = px < 20;
    ctx.textAlign = s === 0 ? 'right' : atLeft ? 'left' : 'center';
    ctx.fillText(s === 0 ? '現在' : `-${s}秒`, s === 0 ? w - 2 : atLeft ? 2 : px, h - 2);
  }

  stations.forEach((s, row) => {
    const top = row * ROW_H;
    const mid = top + ROW_H / 2;
    const trace = buildTrace(buffers.get(stationId(s)) ?? [], from);

    let alert = false;
    if (trace) {
      // 直近の最大振幅と、それ以前（平常時とみなす区間）の最大振幅を比べて揺れを検知する
      const lastT = trace.t[trace.t.length - 1]!;
      let recentPeak = 0;
      let earlierPeak = 0;
      for (let i = 0; i < trace.v.length; i++) {
        const a = Math.abs(trace.v[i]!);
        if (trace.t[i]! > lastT - RECENT_MS) recentPeak = Math.max(recentPeak, a);
        else earlierPeak = Math.max(earlierPeak, a);
      }
      const peak = Math.max(recentPeak, earlierPeak);
      alert = earlierPeak > 0 && recentPeak > earlierPeak * ALERT_RATIO;
      const scale = peak > 0 ? (ROW_H * 0.46) / peak : 0;

      ctx.strokeStyle = alert ? '#fbbf24' : '#e2e8f0';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const gapMs = 1500;
      for (let i = 0; i < trace.t.length; i++) {
        const px = x(trace.t[i]!);
        const py = mid - trace.v[i]! * scale;
        if (i === 0 || trace.t[i]! - trace.t[i - 1]! > gapMs) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgb(148 163 184 / 0.3)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(w, mid);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 観測点名（波形の上に重ねるので背景を敷く）
    const label = `${s.name}（${s.note}）`;
    ctx.font = '12px "Noto Sans JP", system-ui, sans-serif';
    ctx.textAlign = 'left';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgb(15 23 42 / 0.75)';
    ctx.fillRect(2, top + 2, tw + 8, 17);
    ctx.fillStyle = alert ? '#fbbf24' : trace ? '#cbd5e1' : '#64748b';
    ctx.fillText(label, 6, top + 15);
  });
}

export function WaveformPanel() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { buffers, version, status, latestMs } = useWaveforms(seismicStations);
  const now = useNow(1000);

  useEffect(() => {
    if (canvas.current) drawPanel(canvas.current, seismicStations, buffers, now);
  }, [buffers, version, now]);

  const lag = latestMs ? Math.max(0, Math.round((now - latestMs) / 1000)) : null;
  const right = status === 'error' ? <span className="text-red-400">取得エラー</span> : lag != null ? `${lag}秒遅れ` : '取得中…';

  return (
    <Panel title="地震波形（上下動）" right={right} className="shrink-0">
      <canvas ref={canvas} className="block w-full" style={{ height: seismicStations.length * ROW_H + 14 }} />
      <p className="px-3 pb-1.5 text-[10px] text-slate-500">
        EarthScope / 気象庁ほか。各波形は個別に自動スケール。約15〜30秒遅れで更新。
      </p>
    </Panel>
  );
}
