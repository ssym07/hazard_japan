"""気象庁 JMA2001 走時表 (tjma2001) から、P/S 波の到達半径計算用の軽量 JSON を作る。

使い方:
  1. https://www.data.jma.go.jp/eqev/data/bulletin/catalog/appendix/trtime/trt_j.html から tjma2001.zip を取得して展開
  2. python3 scripts/build-traveltime.py <tjma2001 のパス>

出力: packages/shared/src/data/tjma2001.json
  { depths: [km...], distances: [km...], p: [[秒...] 深さごと], s: [[秒...] 深さごと] }
出典: 気象庁 走時表（気象庁ホームページ利用規約に従う）
"""
import json
import os
import sys

DEPTHS = [0, 10, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600, 700]
MAX_DIST = 1500

table = {}
with open(sys.argv[1], encoding='ascii') as f:
    for line in f:
        parts = line.split()
        # "P    0.416 S    0.703   0      2"
        if len(parts) != 6:
            continue
        p, s, depth, dist = float(parts[1]), float(parts[3]), int(parts[4]), int(parts[5])
        if depth in DEPTHS and dist <= MAX_DIST:
            table[(depth, dist)] = (p, s)

distances = sorted({d for (_, d) in table})
out = {
    'depths': DEPTHS,
    'distances': distances,
    'p': [[round(table[(z, d)][0], 1) for d in distances] for z in DEPTHS],
    's': [[round(table[(z, d)][1], 1) for d in distances] for z in DEPTHS],
}
dst = os.path.join(os.path.dirname(__file__), '..', 'packages', 'shared', 'src', 'data', 'tjma2001.json')
with open(dst, 'w') as f:
    json.dump(out, f, separators=(',', ':'))
print(f'{len(DEPTHS)} depths x {len(distances)} distances -> {os.path.getsize(dst)} bytes')
