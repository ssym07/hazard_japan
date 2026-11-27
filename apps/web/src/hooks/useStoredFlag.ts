// ブラウザに保存する ON/OFF の設定（表示の切り替えなど）。保存できない環境では、その場限りの設定になる。

import { useCallback, useState } from 'react';

function load(key: string, initial: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v == null ? initial : v === '1';
  } catch {
    return initial;
  }
}

export function useStoredFlag(key: string, initial: boolean): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState(() => load(key, initial));
  const set = useCallback(
    (next: boolean) => {
      setValue(next);
      try {
        localStorage.setItem(key, next ? '1' : '0');
      } catch {
        // 保存できなくても切り替えはできる
      }
    },
    [key],
  );
  return [value, set];
}
