// data/cameras.json のライブカメラが今も見られるかを一括で確かめる。
//
// 各カメラについて、YouTube の動画ページから「配信中か」「埋め込みできるか」を調べる。
// videoId の配信が止まっていても、channelId があればそのチャンネルで今配信中の動画を探し、
// 見つかれば差し替え候補として示す（--fix を付けると cameras.json を書き換える）。
//
// 使い方:
//   pnpm check:cameras          結果を表示するだけ
//   pnpm check:cameras --fix    差し替え候補があるカメラの videoId を書き換える
//
// 問題のあるカメラが 1 台でもあれば終了コード 1 を返す。

import { readFileSync, writeFileSync } from 'node:fs';
import { resolveYoutubeLive } from '../packages/shared/src/feeds.ts';

const FILE = new URL('../data/cameras.json', import.meta.url);
/** 同時に問い合わせる数（YouTube に負荷をかけすぎない程度） */
const CONCURRENCY = 6;
const fix = process.argv.includes('--fix');

const cameras = JSON.parse(readFileSync(FILE, 'utf8'));

/** 動画ページから配信中かどうかと埋め込み可否を読み取る。動画が見つからなければ null */
async function inspect(videoId) {
  const html = await fetch(`https://www.youtube.com/watch?v=${videoId}`, { headers: { 'Accept-Language': 'ja' } }).then((r) => r.text());
  if (!html.includes(`"videoId":"${videoId}"`)) return null;
  return {
    live: html.includes('"isLiveNow":true'),
    embeddable: !html.includes('"playableInEmbed":false'),
  };
}

/**
 * 1 台を調べる。status は次のいずれか:
 *   ok        配信中で埋め込みできる
 *   replaced  登録した動画は止まっているが、同じチャンネルで別の配信が見つかった（newVideoId）
 *   offline   配信していない
 *   gone      動画が削除・非公開
 *   noembed   配信中だが埋め込みが禁止された
 *   error     問い合わせに失敗した
 */
async function check(cam) {
  const { videoId, channelId } = cam.youtube;
  try {
    const current = videoId ? await inspect(videoId) : null;
    if (current?.live) return { cam, status: current.embeddable ? 'ok' : 'noembed' };
    // 止まっている（または channelId だけの）カメラは、チャンネルの今の配信を探す
    const liveId = channelId ? await resolveYoutubeLive(channelId) : null;
    const next = liveId && liveId !== videoId ? await inspect(liveId) : null;
    if (next?.live) {
      if (!next.embeddable) return { cam, status: 'noembed', newVideoId: liveId };
      // channelId だけのカメラは実行時に解決するので、見つかればそのままで良い
      return videoId ? { cam, status: 'replaced', newVideoId: liveId } : { cam, status: 'ok' };
    }
    return { cam, status: videoId && !current ? 'gone' : 'offline' };
  } catch (e) {
    return { cam, status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

async function runAll(items, worker) {
  const results = new Array(items.length);
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await worker(items[i]);
        process.stderr.write(`\r確認中 ${++done}/${items.length}`);
      }
    }),
  );
  process.stderr.write('\n');
  return results;
}

const LABEL = {
  replaced: '動画が変わった（差し替え候補あり）',
  offline: '配信していない',
  gone: '動画が削除・非公開',
  noembed: '埋め込みが禁止された',
  error: '確認できなかった',
};

const results = await runAll(cameras, check);
const problems = results.filter((r) => r.status !== 'ok');

console.log(`ライブカメラ ${cameras.length} 台: 正常 ${cameras.length - problems.length} 台 / 要確認 ${problems.length} 台`);
for (const status of Object.keys(LABEL)) {
  const list = problems.filter((r) => r.status === status);
  if (list.length === 0) continue;
  console.log(`\n■ ${LABEL[status]}（${list.length} 台）`);
  for (const { cam, newVideoId, message } of list) {
    const ref = cam.youtube.videoId ? `https://www.youtube.com/watch?v=${cam.youtube.videoId}` : `https://www.youtube.com/channel/${cam.youtube.channelId}/live`;
    console.log(`  ${cam.id}  ${cam.pref} ${cam.name}（${cam.author}）`);
    console.log(`    ${ref}`);
    if (newVideoId) console.log(`    → 新しい配信: https://www.youtube.com/watch?v=${newVideoId}`);
    if (message) console.log(`    ${message}`);
  }
}

if (fix) {
  const replaced = results.filter((r) => r.status === 'replaced');
  // 書式を崩さないよう、ファイル中の動画 ID の文字列だけを置き換える（動画 ID はカメラごとに異なる）
  let text = readFileSync(FILE, 'utf8');
  for (const { cam, newVideoId } of replaced) text = text.replace(`"videoId": "${cam.youtube.videoId}"`, `"videoId": "${newVideoId}"`);
  if (replaced.length > 0) writeFileSync(FILE, text);
  console.log(`\n--fix: ${replaced.length} 台の videoId を差し替えました`);
} else if (problems.some((r) => r.status === 'replaced')) {
  console.log('\n差し替え候補は `pnpm check:cameras --fix` で cameras.json に反映できます');
}

process.exit(problems.length > 0 ? 1 : 0);
