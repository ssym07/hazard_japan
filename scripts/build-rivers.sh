#!/usr/bin/env bash
# 指定河川洪水予報の対象河川の線を、国土数値情報「河川」（W05）から取り出して地図表示用の GeoJSON にする。
# 氾濫の情報（レベル２氾濫注意報〜レベル５氾濫特別警報）が出た河川を、地図上で線として強調表示するのに使う。
#
# 河川の対応付け:
#   気象庁の河川コード（12 桁、例: 890911000100 = 球磨川）の先頭 10 桁は、
#   国土数値情報の河川コード（W05_002 = 水系コード 6 桁 + 河川コード 4 桁）と同じ。
#   末尾 2 桁は同じ河川の予報区間の番号なので、区間を分けた河川は河川全体を描く。
#
# 使い方:
#   scripts/build-rivers.sh [キャッシュ用ディレクトリ]
#   （47 都道府県分の zip、合計 300MB ほどをダウンロードする。2 回目以降はキャッシュを使う）
#
# 出典: 国土数値情報（河川データ）国土交通省、気象庁 指定河川洪水予報の河川一覧
set -euo pipefail

cache="${1:-${TMPDIR:-/tmp}/hazard-w05}"
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/apps/web/public/geo/rivers.json"
mkdir -p "$cache"

# 気象庁が指定河川洪水予報を発表する河川（予報区間ごとの 12 桁コード）
codes=$(curl -fsSL https://www.jma.go.jp/bosai/flood/const/river_order.json |
  node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>console.log([...new Set(Object.keys(JSON.parse(s)).map((k)=>k.slice(0,10)))].join("|")))')
echo "対象河川: $(tr '|' '\n' <<<"$codes" | wc -l | tr -d ' ') 河川"

shps=()
for n in $(seq -w 1 47); do
  zip="$cache/W05_${n}_GML.zip"
  if [ ! -s "$zip" ]; then
    # 整備年度が都道府県ごとに異なる（平成18〜21年度）ので、ある版を順に探す
    for v in 07 08 09 06; do
      if curl -fsSL -o "$zip.part" "https://nlftp.mlit.go.jp/ksj/gml/data/W05/W05-$v/W05-${v}_${n}_GML.zip" 2>/dev/null; then
        mv "$zip.part" "$zip"
        echo "ダウンロード: ${n}（W05-${v}）"
        break
      fi
    done
    [ -s "$zip" ] || { echo "取得できませんでした: ${n}" >&2; exit 1; }
  fi
  dir="$cache/$n"
  [ -d "$dir" ] || unzip -o -q "$zip" -d "$dir"
  shps+=("$(find "$dir" -name '*_Stream.shp' | head -1)")
done

# 都道府県ごとのファイルを結合し、対象河川だけを残して河川ごとに 1 つの線にまとめる
pnpm exec mapshaper -i "${shps[@]}" combine-files encoding=sjis \
  -merge-layers force \
  -filter "/^(${codes})$/.test(W05_002)" \
  -rename-fields code=W05_002,name=W05_004 \
  -dissolve code copy-fields=name \
  -simplify 8% weighted \
  -filter-fields code,name \
  -o "$out" format=geojson precision=0.0005

ls -l "$out"
