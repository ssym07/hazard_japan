// 上流ソースへの接続。MVP ではブラウザから直接接続する（いずれも CORS 許可済み）。

import { fromP2P, fromWolfxEew, nowISO, type NewsEvent } from '@hazard/shared';
import { useEffect } from 'react';
import { ingest, setConn, setNews, type EventState } from '../stores/events';

const P2P_HISTORY = 'https://api.p2pquake.net/v2/history';
const P2P_WS = 'wss://api.p2pquake.net/v2/ws';
const WOLFX_WS = 'wss://ws-api.wolfx.jp/jma_eew';
const NHK_RSS = 'https://www3.nhk.or.jp/rss/news/cat0.xml';
const NEWS_INTERVAL_MS = 5 * 60 * 1000;

/** 切断時に指数バックオフで再接続する WebSocket */
function connect(name: keyof EventState['conn'], url: string, onMessage: (data: unknown) => void) {
  let ws: WebSocket | null = null;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const open = () => {
    setConn(name, 'connecting');
    ws = new WebSocket(url);
    ws.onopen = () => {
      retry = 0;
      setConn(name, 'open');
    };
    ws.onmessage = (ev) => {
      try {
        onMessage(JSON.parse(ev.data as string));
      } catch {
        // 非 JSON（ping 等）は無視
      }
    };
    ws.onerror = () => setConn(name, 'error');
    ws.onclose = () => {
      if (closed) return;
      setConn(name, 'closed');
      const delay = Math.min(30_000, 1000 * 2 ** retry++);
      timer = setTimeout(open, delay);
    };
  };
  open();

  return () => {
    closed = true;
    clearTimeout(timer);
    ws?.close();
  };
}

async function loadP2PHistory() {
  // 新しい順で返るので、古い順に流し込む
  const [quakes, tsunamis] = await Promise.all([
    fetch(`${P2P_HISTORY}?codes=551&limit=40`).then((r) => r.json() as Promise<unknown[]>),
    fetch(`${P2P_HISTORY}?codes=552&limit=1`).then((r) => r.json() as Promise<unknown[]>),
  ]);
  const receivedAt = nowISO();
  [...quakes, ...tsunamis].reverse().forEach((raw) => {
    const e = fromP2P(raw, receivedAt);
    if (e) ingest(e);
  });
}

const HAZARD_WORDS: [RegExp, NewsEvent['relatedKinds'][number]][] = [
  [/地震|震度|震源/, 'quake'],
  [/津波/, 'tsunami'],
  [/土砂|がけ崩れ|土石流|大雨/, 'landslide'],
];

async function loadNews() {
  const xml = await fetch(NHK_RSS).then((r) => r.text());
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const receivedAt = nowISO();
  const news = [...doc.querySelectorAll('item')].map((item, i): NewsEvent => {
    const title = item.querySelector('title')?.textContent ?? '';
    const url = item.querySelector('link')?.textContent ?? '';
    const pub = item.querySelector('pubDate')?.textContent;
    const publishedAt = pub ? new Date(pub).toISOString() : receivedAt;
    const relatedKinds = HAZARD_WORDS.filter(([re]) => re.test(title)).map(([, k]) => k);
    return {
      kind: 'news',
      id: `rss:${url || i}`,
      eventKey: `news:${url || i}`,
      revision: 0,
      source: 'rss',
      status: 'actual',
      issuedAt: publishedAt,
      receivedAt,
      severity: 0,
      title,
      url,
      publisher: 'NHK',
      publishedAt,
      relatedKinds,
    };
  });
  setNews(news);
}

export function useEventStream() {
  useEffect(() => {
    loadP2PHistory().catch(() => setConn('p2p', 'error'));

    const closeP2P = connect('p2p', P2P_WS, (data) => {
      const e = fromP2P(data);
      if (e) ingest(e);
    });
    const closeWolfx = connect('wolfx', WOLFX_WS, (data) => {
      const e = fromWolfxEew(data);
      if (e) ingest(e);
    });

    const pollNews = () =>
      loadNews()
        .then(() => setConn('news', 'open'))
        .catch(() => setConn('news', 'error'));
    pollNews();
    const newsTimer = setInterval(pollNews, NEWS_INTERVAL_MS);

    return () => {
      closeP2P();
      closeWolfx();
      clearInterval(newsTimer);
    };
  }, []);
}
