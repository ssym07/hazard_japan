import { useSyncExternalStore } from 'react';

/** Tailwind の lg ブレークポイント（PC レイアウト）以上か */
const QUERY = '(min-width: 1024px)';

export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (l) => {
      const mq = window.matchMedia(QUERY);
      mq.addEventListener('change', l);
      return () => mq.removeEventListener('change', l);
    },
    () => window.matchMedia(QUERY).matches,
  );
}
