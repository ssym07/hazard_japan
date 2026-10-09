import { useEffect, useState } from 'react';

/** 常時表示用に画面スリープを防ぐ。タブ復帰時に再取得する */
export function useWakeLock() {
  const [enabled, setEnabled] = useState(false);
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  useEffect(() => {
    if (!enabled || !supported) return;
    let lock: WakeLockSentinel | null = null;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock
        .request('screen')
        .then((l) => (lock = l))
        .catch(() => setEnabled(false));
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      document.removeEventListener('visibilitychange', acquire);
      lock?.release();
    };
  }, [enabled, supported]);

  return { supported, enabled, toggle: () => setEnabled((v) => !v) };
}
