// PC の左右の列で共通の「上端のつまみをドラッグして高さを変える」処理。
// 列の下端は固定で、上端を下げる量（offset）を保存・復元する。

import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

/**
 * PC の左右の列の中身の縮小率。列の幅をこの割合にし、中のパネルは CSS の zoom で縮める
 * （パネルの中身は縮小前の大きさで組まれ、表示だけが小さくなる）。
 * zoom を掛けた要素の offsetHeight は縮小前の値なので、列の計算には実寸（measure）を使う。
 */
export const COLUMN_ZOOM = 0.8;
/** zoom を掛けたパネルの画面上の高さ（px） */
export const measure = (el: Element | null | undefined) => el?.getBoundingClientRect().height ?? 0;

/** つまみの高さ＋列内の間隔（px） */
export const HANDLE_H = 16 + 8;

/** 列の上端の余白 0.75rem(12px) と、下端 bottom-20(80px。地図下部の雨雲のバーと出典に重ならない高さ) */
const TOP_GAP = 12;
const BOTTOM_GAP = 80;

function load(key: string): number {
  try {
    return Math.max(0, Number(localStorage.getItem(key)) || 0);
  } catch {
    return 0;
  }
}

/**
 * @param storageKey 上端を下げた量を保存する localStorage のキー
 * @param minHeight  列をこれ以上低くできない高さ（px）。つまみを含む
 * @param watch      大きさが変わったら上限を計算し直す要素
 */
export function useResizableColumn(storageKey: string, minHeight: () => number, watch: RefObject<Element | null>[] = []) {
  const aside = useRef<HTMLElement>(null);
  const [offset, setOffset] = useState(() => load(storageKey));
  const [height, setHeight] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startY: number; startOffset: number } | null>(null);
  const minHeightRef = useRef(minHeight);
  minHeightRef.current = minHeight;

  const save = useCallback(
    (v: number) => {
      try {
        localStorage.setItem(storageKey, String(Math.round(v)));
      } catch {
        // 保存できなくても操作は有効
      }
    },
    [storageKey],
  );

  /** 上端を下げられる最大量。列自身の高さは縮むので、親（main）の高さから求める */
  const maxOffset = useCallback(() => {
    const parent = aside.current?.parentElement;
    if (!parent) return 0;
    const headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 0;
    const full = parent.clientHeight - headerH - TOP_GAP - BOTTOM_GAP;
    return Math.max(0, full - minHeightRef.current());
  }, []);

  // 列の高さを追跡し、保存値が大きすぎる場合やウィンドウを縮めた場合は上限に収める
  useEffect(() => {
    const el = aside.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const ro = new ResizeObserver(() => {
      setHeight(el.offsetHeight);
      setOffset((o) => Math.min(o, maxOffset()));
    });
    ro.observe(el);
    ro.observe(parent);
    watch.forEach((r) => r.current && ro.observe(r.current));
    return () => ro.disconnect();
    // watch は初回に渡された要素を監視する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxOffset]);

  const handleProps = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { startY: e.clientY, startOffset: offset };
      setDragging(true);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (!drag.current) return;
      const next = drag.current.startOffset + (e.clientY - drag.current.startY);
      setOffset(Math.min(Math.max(0, next), maxOffset()));
    },
    onPointerUp: () => {
      if (!drag.current) return;
      drag.current = null;
      setDragging(false);
      save(offset);
    },
    /** ダブルクリックで最大 ↔ 最小を切り替える */
    onDoubleClick: () => {
      const next = offset > 0 ? 0 : maxOffset();
      setOffset(next);
      save(next);
    },
  };

  return { aside, offset, setOffset, height, dragging, handleProps };
}
