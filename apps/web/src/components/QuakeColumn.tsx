import type { EewEvent, QuakeEvent } from '@hazard/shared';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { EewPanel } from './EewPanel';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { LatestQuake, QuakeList } from './QuakeList';

const STORAGE_KEY = 'hazard:left-offset';
/** つまみの高さ＋列内の間隔（px） */
const HANDLE_H = 16 + 8;
/** 地震履歴の表示に使える高さがこれを下回ったら、履歴を隠す */
const HISTORY_MIN = 90;

function loadOffset(): number {
  try {
    return Math.max(0, Number(localStorage.getItem(STORAGE_KEY)) || 0);
  } catch {
    return 0;
  }
}

interface Props {
  quakes: QuakeEvent[];
  eews: EewEvent[];
  selectedKey: string | null;
  onSelect: (eventKey: string | null) => void;
  /** 速報バナーが出ている間は、自動で元の高さに戻す */
  alerting: boolean;
}

/**
 * 左の列（緊急地震速報・最新の地震・地震履歴）。
 * PC では上端のつまみをドラッグして高さを変えられる。下端は固定で、上端を下げるほど低くなる。
 */
export function QuakeColumn({ quakes, eews, selectedKey, onSelect, alerting }: Props) {
  const aside = useRef<HTMLElement>(null);
  /** 常に表示する部分（緊急地震速報・最新の地震） */
  const pinned = useRef<HTMLDivElement>(null);
  /** 上端を初期位置から何 px 下げたか */
  const [offset, setOffset] = useState(loadOffset);
  const [height, setHeight] = useState<number | null>(null);
  const drag = useRef<{ startY: number; startOffset: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const save = useCallback((v: number) => {
    try {
      localStorage.setItem(STORAGE_KEY, String(Math.round(v)));
    } catch {
      // 保存できなくても操作は有効
    }
  }, []);

  /**
   * 上端を下げられる最大量。最新の地震（と緊急地震速報）が欠けずに収まる高さまで下げられる。
   * 列自身の高さは縮むので、親（main）の高さから求める。
   */
  const maxOffset = useCallback(() => {
    const el = aside.current;
    const parent = el?.parentElement;
    if (!el || !parent || !pinned.current) return 0;
    const headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 0;
    // 上端の余白 0.75rem(12px) と、下端 bottom-14(56px) を除いた高さが列の最大高さ
    const full = parent.clientHeight - headerH - 12 - 56;
    return Math.max(0, full - (HANDLE_H + pinned.current.offsetHeight));
  }, []);

  useEffect(() => {
    if (alerting) setOffset(0);
  }, [alerting]);

  // 列の実際の高さを追跡して、1 行カード表示に切り替えるかを決める
  useEffect(() => {
    const el = aside.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const ro = new ResizeObserver(() => {
      setHeight(el.offsetHeight);
      // 保存値が大きすぎる場合や、ウィンドウを縮めた場合は上限に収める
      setOffset((o) => Math.min(o, maxOffset()));
    });
    ro.observe(el);
    ro.observe(parent);
    if (pinned.current) ro.observe(pinned.current);
    return () => ro.disconnect();
  }, [maxOffset]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, startOffset: offset };
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const next = drag.current.startOffset + (e.clientY - drag.current.startY);
    setOffset(Math.min(Math.max(0, next), maxOffset()));
  };
  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    save(offset);
  };
  const toggle = () => {
    const next = offset > 0 ? 0 : maxOffset();
    setOffset(next);
    save(next);
  };

  const latest = quakes[0];
  const desktop = useIsDesktop();
  // PC では列の高さから固定部分を引いた残りが少なければ、地震履歴を隠す（スマホでは常に表示）
  const historyRoom = height != null && pinned.current ? height - HANDLE_H - pinned.current.offsetHeight - 8 : Infinity;
  const showHistory = !desktop || historyRoom >= HISTORY_MIN;

  return (
    <aside
      ref={aside}
      style={{ ['--col-offset' as string]: `${offset}px` }}
      // スマホでは列の箱を取り払い（contents）、中のパネルを App 側の 1 列の並びに組み込む
      className={`max-lg:contents lg:flex lg:flex-col lg:gap-2 lg:pointer-events-none lg:absolute lg:top-[calc(var(--header-h)+0.75rem+var(--col-offset))] lg:bottom-14 lg:left-3 lg:w-[22rem] lg:p-0 [&>*]:pointer-events-auto ${
        dragging ? '' : 'lg:transition-[top] lg:duration-300 lg:ease-out'
      } ${showHistory ? '' : 'lg:justify-end'}`}
    >
      {/* 高さ調整のつまみ（PC のみ） */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="左の列の高さを変える"
        title="ドラッグで高さを変更（ダブルクリックで履歴の表示／非表示）"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={toggle}
        className="group hidden h-4 shrink-0 cursor-ns-resize touch-none items-center justify-center lg:flex"
      >
        <span className="h-1.5 w-14 rounded-full bg-slate-500/70 shadow transition-colors group-hover:bg-sky-400 group-active:bg-sky-300" />
      </div>

      <div ref={pinned} className="max-lg:contents lg:flex lg:shrink-0 lg:flex-col lg:gap-2">
        <EewPanel eews={eews} className="max-lg:order-1 max-lg:col-span-2" />
        {latest && <LatestQuake q={latest} selected={latest.eventKey === selectedKey} onSelect={onSelect} className="max-lg:order-2 max-lg:h-[45dvh] max-lg:min-h-64" />}
      </div>
      {showHistory && <QuakeList quakes={quakes.slice(1)} selectedKey={selectedKey} onSelect={onSelect} className="max-lg:order-6 max-lg:col-span-2" />}
    </aside>
  );
}
