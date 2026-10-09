// 防災モニターの Worker。apps/web のビルド結果（静的アセット）を配信し、
// ブラウザから直接取得できない外部リソースだけを中継する。
//   /rss/<key>               ニュース RSS（CORS 非対応のもの）
//   /api/yt-live?channel=UC… チャンネルで現在配信中の YouTube 動画 ID

// 共通パッケージ全体ではなく中継の定義だけを読み込む（走時表など Worker に不要なデータを含めないため）
import { resolveYoutubeLive, RSS_FEEDS, YOUTUBE_CHANNEL_ID } from '@hazard/shared/feeds';

interface Env {
  ASSETS: Fetcher;
}

/** 中継結果をエッジで使い回す時間（秒） */
const RSS_TTL = 180;
const YT_LIVE_TTL = 300;

const json = (body: unknown, status = 200, maxAge = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${maxAge}` },
  });

/** Cache API で結果を使い回す。キャッシュがなければ make() で作って保存する */
async function cached(req: Request, ctx: ExecutionContext, make: () => Promise<Response>): Promise<Response> {
  const cache = caches.default;
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await make();
  if (res.ok) ctx.waitUntil(cache.put(req, res.clone()));
  return res;
}

async function rss(key: string, req: Request, ctx: ExecutionContext): Promise<Response> {
  const url = RSS_FEEDS[key];
  if (!url) return json({ error: 'unknown feed' }, 404);
  return cached(req, ctx, async () => {
    const upstream = await fetch(url, { headers: { 'User-Agent': 'hazard-japan (personal disaster dashboard)' } });
    if (!upstream.ok) return json({ error: `upstream ${upstream.status}` }, 502);
    return new Response(upstream.body, {
      headers: {
        'Content-Type': upstream.headers.get('Content-Type') ?? 'application/xml; charset=utf-8',
        'Cache-Control': `public, max-age=${RSS_TTL}`,
      },
    });
  });
}

async function ytLive(req: Request, ctx: ExecutionContext): Promise<Response> {
  const channel = new URL(req.url).searchParams.get('channel') ?? '';
  if (!YOUTUBE_CHANNEL_ID.test(channel)) return json({ error: 'invalid channel' }, 400);
  return cached(req, ctx, async () => {
    try {
      return json({ videoId: await resolveYoutubeLive(channel) }, 200, YT_LIVE_TTL);
    } catch {
      return json({ error: 'fetch failed' }, 502);
    }
  });
}

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (req.method !== 'GET') return env.ASSETS.fetch(req);
    if (pathname.startsWith('/rss/')) return rss(pathname.slice('/rss/'.length), req, ctx);
    if (pathname === '/api/yt-live') return ytLive(req, ctx);
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
