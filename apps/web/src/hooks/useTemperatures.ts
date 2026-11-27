// 各地の気温（アメダス）。表示を ON にしている間だけ取得し、10 分ごとに取り直す。

import { useEffect, useState } from 'react';
import { loadTemperatures, type Temperatures } from '../map/temperatureLayer';

/** アメダスは 10 分ごとに更新される */
const REFRESH_MS = 10 * 60 * 1000;

export function useTemperatures(enabled: boolean): { data: Temperatures | null; error: boolean } {
  const [data, setData] = useState<Temperatures | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () =>
      loadTemperatures()
        .then((d) => {
          if (cancelled) return;
          setData(d);
          setError(false);
        })
        .catch(() => !cancelled && setError(true));
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [enabled]);
  return { data: enabled ? data : null, error };
}
