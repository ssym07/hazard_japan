// 雨雲レーダーの状態（表示の ON/OFF・コマの一覧・表示中のコマ・再生中か）。
// ON の間だけ時刻の一覧を取得し、新しい観測が出たら（最新のコマを見ているときは）最新へ進める。

import { useCallback, useEffect, useRef, useState } from 'react';
import { loadRadarFrames, type RadarFrame } from '../map/radarLayer';

const STORAGE_KEY = 'hazard:radar';
/** 時刻の一覧を取り直す間隔（観測は 5 分ごと、気象庁側のキャッシュは 60 秒） */
const REFRESH_MS = 2.5 * 60 * 1000;
/** 再生時の 1 コマの表示時間。5 分ごとのコマは速く、1 時間ごとのコマ（今後の雨）はゆっくり送る */
const STEP_MS = { nowcast: 250, rasrf: 600 } as const;
/** 再生で最後（1 時間先）のコマに着いたら、少し止めてから最初に戻る */
const END_PAUSE_MS = 1500;

/** URL に ?radar があれば最初から表示する。なければ前回の状態 */
function loadEnabled(): boolean {
  if (new URLSearchParams(location.search).has('radar')) return true;
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export interface RadarState {
  enabled: boolean;
  toggle: () => void;
  frames: RadarFrame[];
  /** 表示中のコマ（frames の添字） */
  index: number;
  setIndex: (i: number) => void;
  /** 最新の実況のコマ */
  latestIndex: number;
  playing: boolean;
  setPlaying: (p: boolean) => void;
  error: boolean;
}

export function useRadar(): RadarState {
  const [enabled, setEnabled] = useState(loadEnabled);
  const [frames, setFrames] = useState<RadarFrame[]>([]);
  const [index, setIndexState] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  /** 最新の実況のコマを見ているか（更新時に最新へ追従するかどうか） */
  const followLatest = useRef(true);

  // 予報のコマは実況・解析のあとに並ぶので、予報でないコマの数 − 1 が最新の実況
  const latestIndex = Math.max(0, frames.filter((f) => !f.forecast).length - 1);

  const toggle = useCallback(() => {
    setEnabled((v) => {
      try {
        localStorage.setItem(STORAGE_KEY, v ? '0' : '1');
      } catch {
        // 保存できなくても表示の切り替えはできる
      }
      return !v;
    });
    setPlaying(false);
    followLatest.current = true;
  }, []);

  const setIndex = useCallback((i: number) => {
    setIndexState(i);
    setPlaying(false);
  }, []);

  // 時刻の一覧の取得（ON の間だけ）
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const refresh = () =>
      loadRadarFrames()
        .then((next) => {
          if (cancelled) return;
          setError(false);
          setFrames((prev) => {
            // 同じ一覧なら作り直さない（地図のレイヤーを作り直さないため）
            if (prev.length === next.length && prev.every((f, i) => f.basetime === next[i]!.basetime && f.validtime === next[i]!.validtime)) return prev;
            return next;
          });
        })
        .catch(() => !cancelled && setError(true));
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [enabled]);

  // 一覧が変わったら、最新を見ていたなら最新へ、そうでなければ範囲内に収める
  useEffect(() => {
    if (frames.length === 0) return;
    // 追従するかどうかはこの時点で決める（更新関数の中で読むと、下の effect が先に書き換えてしまう）
    const follow = followLatest.current;
    setIndexState((i) => (follow ? latestIndex : Math.min(i, frames.length - 1)));
  }, [frames, latestIndex]);

  useEffect(() => {
    followLatest.current = index === latestIndex;
  }, [index, latestIndex]);

  // 再生
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const atEnd = index >= frames.length - 1;
    const timer = setTimeout(() => setIndexState(atEnd ? 0 : index + 1), atEnd ? END_PAUSE_MS : STEP_MS[frames[index]?.kind ?? 'nowcast']);
    return () => clearTimeout(timer);
  }, [playing, index, frames.length]);

  return { enabled, toggle, frames, index, setIndex, latestIndex, playing, setPlaying, error };
}
