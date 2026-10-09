import type { PointerEvent } from 'react';

interface Props {
  label: string;
  title: string;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onDoubleClick: () => void;
}

/** PC の列の上端にある、高さ調整のつまみ（スマホでは表示しない） */
export function ColumnHandle({ label, title, onPointerUp, ...handlers }: Props) {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      title={title}
      {...handlers}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className="group hidden h-4 shrink-0 cursor-ns-resize touch-none items-center justify-center lg:flex"
    >
      <span className="h-1.5 w-14 rounded-full bg-slate-500/70 shadow transition-colors group-hover:bg-sky-400 group-active:bg-sky-300" />
    </div>
  );
}
