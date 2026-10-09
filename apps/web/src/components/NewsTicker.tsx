import type { NewsEvent } from '@hazard/shared';
import { formatHM } from '../format';

/** 災害関連の見出しを先頭に寄せて横スクロール表示する */
export function NewsTicker({ news }: { news: NewsEvent[] }) {
  if (news.length === 0) {
    return <div className="px-3 py-2 text-sm text-slate-500">ニュース取得中…</div>;
  }
  const items = [...news].sort((a, b) => Number(b.relatedKinds.length > 0) - Number(a.relatedKinds.length > 0));
  // 2 周分並べて継ぎ目なくループさせる
  const loop = [...items, ...items];
  return (
    <div className="ticker group relative flex overflow-hidden py-2" style={{ ['--ticker-duration' as string]: `${items.length * 8}s` }}>
      <span className="z-10 shrink-0 bg-slate-950 pr-3 pl-3 text-xs font-bold text-sky-400">NEWS</span>
      <div className="ticker-track flex shrink-0 gap-10 whitespace-nowrap group-hover:[animation-play-state:paused]">
        {loop.map((n, i) => (
          <a
            key={`${n.id}-${i}`}
            href={n.url}
            target="_blank"
            rel="noreferrer"
            className={`text-sm hover:underline ${n.relatedKinds.length ? 'font-semibold text-amber-300' : 'text-slate-300'}`}
          >
            <span className="mr-2 text-xs text-slate-500">{formatHM(n.publishedAt)}</span>
            <span className="mr-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-normal text-slate-300">{n.publisher}</span>
            {n.title}
          </a>
        ))}
      </div>
    </div>
  );
}
