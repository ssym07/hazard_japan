#!/usr/bin/env bash
# 気象庁「市町村等（気象警報等）」GIS データから、地図表示用の軽量 GeoJSON を作る。
# 気象警報・注意報（土砂災害・大雨・氾濫など）は、この区域（code = 7 桁の区域コード）ごとに発表される。
# name は都道府県名から始まる区域名（例: 熊本県人吉市）。市町村を分割した区域は「八代市西部」のような短い名前にする。
#
# 使い方:
#   1. https://www.data.jma.go.jp/developer/gis.html から「市町村等（気象警報等）」の zip を取得して展開する
#      （zip 内のファイル名は Shift_JIS のため、展開ツールによっては文字化けする。macOS なら unzip -O cp932）
#   2. scripts/build-warning-areas.sh <展開した .shp のパス>
#
# 出典: 気象庁 予報区等GISデータ（気象庁ホームページ利用規約に従う）
set -euo pipefail

src="${1:?usage: build-warning-areas.sh <path/to/市町村等（気象警報等）.shp>}"
out="$(dirname "$0")/../apps/web/public/geo/warning-areas.json"

pnpm exec mapshaper -i "$src" encoding=utf8 \
  -filter-fields regioncode,regionname \
  -rename-fields code=regioncode,name=regionname \
  -each 'name = name.replace(/^気象庁予報警報規程.*「(.+)」の区域$/, "$1")' \
  -simplify 0.4% weighted keep-shapes \
  -clean \
  -o "$out" format=geojson precision=0.001

ls -l "$out"
