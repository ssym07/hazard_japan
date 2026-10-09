import type { ReactNode } from 'react';

export function Panel({ title, right, children, className = '' }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`flex min-h-0 flex-col rounded-lg border border-slate-700/60 bg-slate-900/85 shadow-lg backdrop-blur ${className}`}>
      <header className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <h2 className="text-sm font-semibold tracking-wide text-slate-300">{title}</h2>
        {right && <div className="text-xs text-slate-500">{right}</div>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </section>
  );
}
