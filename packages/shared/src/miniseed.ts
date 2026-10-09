// miniSEED (SEED 2.4) の最小限デコーダ。EarthScope FDSN dataselect の応答を読む用途。
// 対応エンコーディング: Steim1 (10) / Steim2 (11) / INT32 (3)。ビッグエンディアンのみ。

export interface MseedRecord {
  /** "JP.JMM..BHZ" 形式 */
  id: string;
  /** 先頭サンプルの時刻（UNIX ms） */
  startMs: number;
  sampleRate: number;
  samples: Int32Array;
}

function sampleRate(factor: number, multiplier: number): number {
  const f = factor > 0 ? factor : -1 / factor;
  const m = multiplier > 0 ? multiplier : -1 / multiplier;
  return factor === 0 || multiplier === 0 ? 0 : f * m;
}

function btime(v: DataView, o: number): number {
  const year = v.getUint16(o);
  const doy = v.getUint16(o + 2);
  const ms = Date.UTC(year, 0, doy, v.getUint8(o + 4), v.getUint8(o + 5), v.getUint8(o + 6));
  return ms + v.getUint16(o + 8) / 10; // 0.0001 秒単位
}

/** 符号付き n ビット整数として取り出す */
function signed(value: number, bits: number): number {
  const shift = 32 - bits;
  return (value << shift) >> shift;
}

/** Steim1/2 の差分列を復元する。各フレームは 64 バイト（16 ワード） */
function decodeSteim(v: DataView, start: number, end: number, count: number, steim2: boolean): Int32Array {
  const out = new Int32Array(count);
  const diffs: number[] = [];
  let x0 = 0;
  let xn = 0;
  for (let frame = start, fi = 0; frame + 64 <= end && diffs.length < count + 1; frame += 64, fi++) {
    const nibbles = v.getUint32(frame);
    for (let w = 1; w < 16; w++) {
      const word = v.getUint32(frame + w * 4);
      const code = (nibbles >>> (30 - w * 2)) & 0b11;
      if (fi === 0 && w === 1) {
        x0 = word | 0;
        continue;
      }
      if (fi === 0 && w === 2) {
        xn = word | 0;
        continue;
      }
      if (code === 0) continue;
      if (code === 1) {
        // 8bit × 4
        for (let k = 0; k < 4; k++) diffs.push(signed(word >>> (24 - k * 8), 8));
        continue;
      }
      if (!steim2) {
        if (code === 2) for (let k = 0; k < 2; k++) diffs.push(signed(word >>> (16 - k * 16), 16));
        else diffs.push(word | 0);
        continue;
      }
      const dnib = word >>> 30;
      const pack = (n: number, bits: number) => {
        for (let k = 0; k < n; k++) diffs.push(signed(word >>> ((n - 1 - k) * bits), bits));
      };
      if (code === 2) {
        if (dnib === 1) pack(1, 30);
        else if (dnib === 2) pack(2, 15);
        else if (dnib === 3) pack(3, 10);
      } else if (dnib === 0) pack(5, 6);
      else if (dnib === 1) pack(6, 5);
      else if (dnib === 2) pack(7, 4);
    }
  }
  // 先頭の差分は前レコードからの差なので使わない
  out[0] = x0;
  for (let i = 1; i < count && i < diffs.length; i++) out[i] = out[i - 1]! + diffs[i]!;
  if (count > 0 && out[count - 1] !== xn) {
    throw new Error(`Steim integrity check failed: last=${out[count - 1]} expected=${xn}`);
  }
  return out;
}

/** dataselect の応答（複数レコードの連結）をレコード単位に分解する。未対応・破損レコードは読み飛ばす */
export function parseMiniseed(buf: ArrayBuffer): MseedRecord[] {
  const v = new DataView(buf);
  const records: MseedRecord[] = [];
  const text = (o: number, n: number) => String.fromCharCode(...new Uint8Array(buf, o, n)).trim();
  let off = 0;
  while (off + 48 <= buf.byteLength) {
    let recLen = 512;
    let encoding = -1;
    const b1000 = v.getUint16(off + 46);
    if (b1000 && off + b1000 + 8 <= buf.byteLength && v.getUint16(off + b1000) === 1000) {
      encoding = v.getUint8(off + b1000 + 4);
      recLen = 2 ** v.getUint8(off + b1000 + 6);
    }
    const count = v.getUint16(off + 30);
    const dataStart = off + v.getUint16(off + 44);
    const end = Math.min(off + recLen, buf.byteLength);
    const id = `${text(off + 18, 2)}.${text(off + 8, 5)}.${text(off + 13, 2)}.${text(off + 15, 3)}`;
    try {
      let samples: Int32Array | null = null;
      if (encoding === 10 || encoding === 11) samples = decodeSteim(v, dataStart, end, count, encoding === 11);
      else if (encoding === 3) {
        samples = new Int32Array(count);
        for (let i = 0; i < count; i++) samples[i] = v.getInt32(dataStart + i * 4);
      }
      if (samples && count > 0) {
        records.push({
          id,
          startMs: btime(v, off + 20),
          sampleRate: sampleRate(v.getInt16(off + 32), v.getInt16(off + 34)),
          samples,
        });
      }
    } catch {
      // 破損レコードは表示に使わない
    }
    off += recLen;
  }
  return records;
}
