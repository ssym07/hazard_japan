// アラート音の再生。ブラウザの自動再生制限があるため、最初のユーザー操作で AudioContext を有効にする。

import type { Intensity } from '@hazard/shared';
import { useSyncExternalStore } from 'react';

export type AlertTier = 'quake-5-lower' | 'quake-5-upper' | 'quake-6-lower' | 'quake-6-upper' | 'quake-7';

export const TIER_LABEL: Record<AlertTier, string> = {
  'quake-5-lower': '震度5弱',
  'quake-5-upper': '震度5強',
  'quake-6-lower': '震度6弱',
  'quake-6-upper': '震度6強',
  'quake-7': '震度7',
};

/** 震度からアラート音を選ぶ。5弱未満は null（鳴らさない） */
export function tierFor(i: Intensity | null): AlertTier | null {
  switch (i) {
    case '5-':
    case '5-?':
      return 'quake-5-lower';
    case '5+':
      return 'quake-5-upper';
    case '6-':
      return 'quake-6-lower';
    case '6+':
      return 'quake-6-upper';
    case '7':
      return 'quake-7';
    default:
      return null;
  }
}

const STORAGE_KEY = 'hazard:sound';

interface SoundState {
  /** 利用者が音を ON にしているか */
  enabled: boolean;
  /** ブラウザの制限が解除され、実際に鳴らせる状態か */
  unlocked: boolean;
}

let state: SoundState = {
  enabled: (() => {
    try {
      return localStorage.getItem(STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  })(),
  unlocked: false,
};
const listeners = new Set<() => void>();
const setState = (next: Partial<SoundState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

let ctx: AudioContext | null = null;
const buffers = new Map<AlertTier, Promise<AudioBuffer>>();
let current: AudioBufferSourceNode | null = null;

function load(tier: AlertTier): Promise<AudioBuffer> {
  let p = buffers.get(tier);
  if (!p && ctx) {
    const c = ctx;
    p = fetch(`/sounds/${tier}.m4a`)
      .then((r) => r.arrayBuffer())
      .then((b) => c.decodeAudioData(b));
    buffers.set(tier, p);
  }
  return p ?? Promise.reject(new Error('audio not unlocked'));
}

/** ユーザー操作の中で呼ぶ。AudioContext を作成・再開し、音声を先読みする */
export async function unlockAudio() {
  ctx ??= new AudioContext();
  if (ctx.state !== 'running') await ctx.resume();
  setState({ unlocked: ctx.state === 'running' });
  (Object.keys(TIER_LABEL) as AlertTier[]).forEach((t) => load(t).catch(() => {}));
}

// 最初のクリック・キー操作で自動的に有効化する
if (typeof window !== 'undefined') {
  const once = () => {
    unlockAudio().catch(() => {});
    window.removeEventListener('pointerdown', once);
    window.removeEventListener('keydown', once);
  };
  window.addEventListener('pointerdown', once);
  window.addEventListener('keydown', once);
}

/** アラート音を鳴らす。再生中の音は止めて差し替える */
export async function playAlert(tier: AlertTier, { force = false } = {}) {
  if ((!state.enabled && !force) || !ctx || ctx.state !== 'running') return;
  const buf = await load(tier);
  current?.stop();
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  current = src;
}

export function stopAlert() {
  current?.stop();
  current = null;
}

export function setSoundEnabled(enabled: boolean) {
  setState({ enabled });
  if (!enabled) stopAlert();
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // 保存できなくても切替は有効
  }
}

export function useSound(): SoundState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
