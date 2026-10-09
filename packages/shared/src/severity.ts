import { intensityAtLeast } from './intensity';
import type { Intensity, IntensityRange, Severity, TsunamiGrade } from './types';

export function quakeSeverity(max: Intensity | null): Severity {
  if (intensityAtLeast(max, '7')) return 4;
  if (intensityAtLeast(max, '6-')) return 3;
  if (intensityAtLeast(max, '5-')) return 2;
  if (intensityAtLeast(max, '3')) return 1;
  return 0;
}

export function eewSeverity(isWarning: boolean, max: IntensityRange | null): Severity {
  const top = max?.to === 'over' || !max ? max?.from : max.to;
  if (isWarning) return intensityAtLeast(top, '6-') ? 3 : 2;
  return intensityAtLeast(top, '5-') ? 1 : 0;
}

export function tsunamiSeverity(grades: TsunamiGrade[]): Severity {
  if (grades.includes('major-warning')) return 4;
  if (grades.includes('warning')) return 3;
  if (grades.includes('advisory')) return 1;
  return 0;
}
