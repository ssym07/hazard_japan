import type { EewEvent, QuakeEvent } from '@hazard/shared';
import { useEffect, useRef } from 'react';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { HANDLE_H, measure, useResizableColumn } from '../hooks/useResizableColumn';
import { ColumnHandle } from './ColumnHandle';
import { EewPanel } from './EewPanel';
import { LatestQuake, QuakeList } from './QuakeList';

/** 地震履歴の表示に使える高さがこれを下回ったら、履歴を隠す */
const HISTORY_MIN = 90;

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
 * PC では上端のつまみをドラッグして高さを変えられ、最小にすると最新の地震だけが残る。
 */
export function QuakeColumn({ quakes, eews, selectedKey, onSelect, alerting }: Props) {
  /** 常に表示する部分（緊急地震速報・最新の地震） */
  const pinned = useRef<HTMLDivElement>(null);
  const { aside, offset, setOffset, height, dragging, handleProps } = useResizableColumn(
    'hazard:left-offset',
    () => HANDLE_H + measure(pinned.current),
    [pinned],
  );
  const desktop = useIsDesktop();

  useEffect(() => {
    if (alerting) setOffset(0);
  }, [alerting, setOffset]);

  const latest = quakes[0];
  // PC では列の高さから固定部分を引いた残りが少なければ、地震履歴を隠す（スマホでは常に表示）
  const historyRoom = height != null && pinned.current ? height - HANDLE_H - measure(pinned.current) - 8 : Infinity;
  const showHistory = !desktop || historyRoom >= HISTORY_MIN;

  return (
    <aside
      ref={aside}
      style={{ ['--col-offset' as string]: `${offset}px` }}
      // スマホでは列の箱を取り払い（contents）、中のパネルを App 側の並びに組み込む
      className={`max-lg:contents lg:pointer-events-none lg:absolute lg:top-[calc(var(--header-h)+0.75rem+var(--col-offset))] lg:bottom-20 lg:left-3 lg:flex lg:w-[17.6rem] lg:flex-col lg:gap-2 lg:p-0 [&>*]:pointer-events-auto ${
        dragging ? '' : 'lg:transition-[top] lg:duration-300 lg:ease-out'
      } ${showHistory ? '' : 'lg:justify-end'}`}
    >
      <ColumnHandle label="左の列の高さを変える" title="ドラッグで高さを変更（ダブルクリックで履歴の表示／非表示）" {...handleProps} />

      {/* PC: 中のパネルは COLUMN_ZOOM（0.8）で縮小する
          スマホ: 緊急地震速報と最新の地震を、ヘッダーのすぐ下で地図に重ねる窓にする */}
      <div
        ref={pinned}
        className="flex flex-col gap-2 max-lg:absolute max-lg:inset-x-2 max-lg:top-[calc(var(--header-h)+0.5rem)] max-lg:z-10 lg:shrink-0 lg:[zoom:0.8]"
      >
        <EewPanel eews={eews} />
        {/* スマホでは地図を隠しすぎないよう、緊急地震速報が出ている間は最新の地震の窓を出さない */}
        {latest && (desktop || eews.length === 0) && (
          <LatestQuake q={latest} selected={latest.eventKey === selectedKey} onSelect={onSelect} />
        )}
      </div>
      {showHistory && <QuakeList quakes={quakes.slice(1)} selectedKey={selectedKey} onSelect={onSelect} className="max-lg:order-3 max-lg:mx-2 lg:[zoom:0.8]" />}
    </aside>
  );
}
