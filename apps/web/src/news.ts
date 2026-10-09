// ニュース RSS の取得。CORS 非対応の配信元は Vite の開発サーバー経由（/rss/<key>）で取得する。
// 公開時は apps/worker に同じ中継を移す想定。

import { nowISO, type NewsEvent } from '@hazard/shared';

interface NewsSource {
  key: string;
  label: string;
  /** ブラウザから取得する URL（CORS 非対応のものは vite.config.ts の proxy を通す） */
  url: string;
  /** 1 配信元あたりの最大件数 */
  limit: number;
  /** 見出しに災害関連の語を含む記事だけを採用する */
  hazardOnly?: boolean;
}

export const NEWS_SOURCES: NewsSource[] = [
  { key: 'nhk', label: 'NHK', url: 'https://www3.nhk.or.jp/rss/news/cat0.xml', limit: 10 },
  { key: 'yahoo', label: 'Yahoo!', url: '/rss/yahoo', limit: 10 },
  { key: 'asahi', label: '朝日', url: '/rss/asahi', limit: 10 },
  { key: 'mainichi', label: '毎日', url: '/rss/mainichi', limit: 10 },
  // 災害関連の記事を各社から幅広く拾うため、キーワード検索のフィードを使う
  // 本文だけに語を含む無関係な記事も返るため、見出しで絞り込む
  { key: 'google', label: 'Google', url: '/rss/google-disaster', limit: 15, hazardOnly: true },
];

const HAZARD_WORDS: [RegExp, NewsEvent['relatedKinds'][number]][] = [
  [/地震|震度|震源/, 'quake'],
  [/津波/, 'tsunami'],
  [/土砂|がけ崩れ|土石流|大雨|線状降水帯/, 'landslide'],
];

function parseFeed(xml: string, source: NewsSource, receivedAt: string): NewsEvent[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  // RSS 2.0 の <item> と RSS 1.0 (RDF) の <item> のどちらにも一致する
  const items = [...doc.querySelectorAll('item')].map((item): NewsEvent => {
    let title = item.querySelector('title')?.textContent?.trim() ?? '';
    const url = item.querySelector('link')?.textContent?.trim() ?? '';
    // Google ニュースは「見出し - 媒体名」形式なので、媒体名を配信元として分離する
    const via = item.querySelector('source')?.textContent?.trim();
    if (via && title.endsWith(` - ${via}`)) title = title.slice(0, -(via.length + 3));
    const pub = item.querySelector('pubDate')?.textContent ?? item.querySelector('date')?.textContent;
    const parsed = pub ? new Date(pub) : null;
    const publishedAt = parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : receivedAt;
    return {
      kind: 'news',
      id: `rss:${source.key}:${url}`,
      eventKey: `news:${url}`,
      revision: 0,
      source: 'rss',
      status: 'actual',
      issuedAt: publishedAt,
      receivedAt,
      severity: 0,
      title,
      url,
      publisher: via ?? source.label,
      publishedAt,
      relatedKinds: HAZARD_WORDS.filter(([re]) => re.test(title)).map(([, k]) => k),
    };
  });
  return items.filter((n) => !source.hazardOnly || n.relatedKinds.length > 0).slice(0, source.limit);
}

/** 全配信元を並列に取得する。一部が失敗しても取得できた分は返す（全滅時のみ例外） */
export async function loadNews(): Promise<NewsEvent[]> {
  const receivedAt = nowISO();
  const results = await Promise.allSettled(
    NEWS_SOURCES.map(async (s) => {
      const res = await fetch(s.url);
      if (!res.ok) throw new Error(`${s.key}: ${res.status}`);
      return parseFeed(await res.text(), s, receivedAt);
    }),
  );
  const ok = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (ok.length === 0) throw new Error('all news sources failed');

  // 同じ見出しが複数の配信元から届いた場合は 1 件にまとめる
  const seen = new Set<string>();
  return ok
    .flat()
    .filter((n) => {
      const key = n.title.replace(/\s/g, '');
      if (!n.title || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
