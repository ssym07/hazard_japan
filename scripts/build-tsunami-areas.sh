#!/usr/bin/env bash
# 気象庁「津波予報区」GIS データから、地図表示用の軽量 GeoJSON を作る。
# 津波警報・注意報の区域名（例: 静岡県、伊豆諸島）はこの区分に対応する。データは区域ごとの海岸線（線）。
#
# 使い方:
#   1. https://www.data.jma.go.jp/developer/gis.html から「津波予報区」の zip を取得して展開する
#      （zip 内のファイル名は Shift_JIS のため、展開ツールによっては文字化けする）
#   2. scripts/build-tsunami-areas.sh <展開した .shp のパス>
#
# 出典: 気象庁 予報区等GISデータ（気象庁ホームページ利用規約に従う）
set -euo pipefail

src="${1:?usage: build-tsunami-areas.sh <path/to/津波予報区.shp>}"
out="$(dirname "$0")/../apps/web/public/geo/tsunami-areas.json"

# 「帰属未定」の区域は警報の対象にならないので除く
pnpm exec mapshaper -i "$src" encoding=utf8 \
  -filter '!name.startsWith("帰属未定")' \
  -filter-fields code,name \
  -simplify 0.3% weighted keep-shapes \
  -o "$out" format=geojson precision=0.001

ls -l "$out"
