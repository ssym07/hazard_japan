import { INTENSITY_COLOR, INTENSITY_LABEL, type Intensity } from '@hazard/shared';

export function IntensityBadge({ value, size = 'md' }: { value: Intensity | null; size?: 'sm' | 'md' | 'lg' }) {
  const dim = { sm: 'h-6 min-w-6 text-xs', md: 'h-9 min-w-9 text-sm', lg: 'h-14 min-w-14 text-xl' }[size];
  if (!value) {
    return <span className={`${dim} inline-flex items-center justify-center rounded bg-slate-700 px-1 font-bold text-slate-300`}>-</span>;
  }
  const c = INTENSITY_COLOR[value];
  return (
    <span
      className={`${dim} inline-flex items-center justify-center rounded px-1 font-bold tabular-nums`}
      style={{ backgroundColor: c.bg, color: c.fg }}
      title={`震度${INTENSITY_LABEL[value]}`}
    >
      {INTENSITY_LABEL[value]}
    </span>
  );
}
