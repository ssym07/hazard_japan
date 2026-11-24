// 上流ソースへの接続。MVP ではブラウザから直接接続する（いずれも CORS 許可済み）。

import { fromP2P, fromWolfxEew, nowISO, parseJmaFloods, parseJmaWarningMap } from '@hazard/shared';
import { useEffect } from 'react';
import { loadNews } from '../news';
import { ingest, setConn, setNews, setWeather, type EventState } from '../stores/events';

const P2P_HISTORY = 'https://api.p2pquake.net/v2/history';
const P2P_WS = 'wss://api.p2pquake.net/v2/ws';
const WOLFX_WS = 'wss://ws-api.wolfx.jp/jma_eew';
const NEWS_INTERVAL_MS = 5 * 60 * 1000;

const JMA_BOSAI = 'https://www.jma.go.jp/bosai';
/** 警報の更新時刻の確認間隔（気象庁側のキャッシュは 60 秒） */
const WARNING_INTERVAL_MS = 60 * 1000;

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

const fetchJson = (url: string) =>
  fetch(url, { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.json() as Promise<unknown>;
  });

/**
 * 気象警報・注意報と指定河川洪水予報を取得する。
 * 全国の警報（約 1MB）は、更新時刻（map_time.json）が変わったときだけ取り直す。河川の情報は小さいので毎回取る。
 */
function pollWarnings() {
  let lastTime = '';
  let areas: ReturnType<typeof parseJmaWarningMap> = [];
  return async () => {
    try {
      const time = ((await fetchJson(`${JMA_BOSAI}/warning/data/r8/map_time.json`)) as { latestControlDatetime?: string }).latestControlDatetime ?? '';
      const [map, floods] = await Promise.all([
        time !== lastTime ? fetchJson(`${JMA_BOSAI}/warning/data/r8/map.json`) : null,
        fetchJson(`${JMA_BOSAI}/flood/data/r8/flood_xml.json`),
      ]);
      if (map) {
        areas = parseJmaWarningMap(map);
        lastTime = time;
      }
      setWeather({ source: 'jma', updatedAt: time || nowISO(), areas, rivers: parseJmaFloods(floods) });
      setConn('jma', 'open');
    } catch {
      setConn('jma', 'error');
    }
  };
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
        .then((news) => {
          setNews(news);
          setConn('news', 'open');
        })
        .catch(() => setConn('news', 'error'));
    pollNews();
    const newsTimer = setInterval(pollNews, NEWS_INTERVAL_MS);

    const warnings = pollWarnings();
    warnings();
    const warningTimer = setInterval(warnings, WARNING_INTERVAL_MS);

    return () => {
      closeP2P();
      closeWolfx();
      clearInterval(newsTimer);
      clearInterval(warningTimer);
    };
  }, []);
}
