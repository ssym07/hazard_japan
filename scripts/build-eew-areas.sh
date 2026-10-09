#!/usr/bin/env bash
# 気象庁「地震情報／細分区域」GIS データから、地図表示用の軽量 GeoJSON を作る。
# 緊急地震速報の地域名（例: 静岡県中部）はこの区分に対応する。
#
# 使い方:
#   1. https://www.data.jma.go.jp/developer/gis.html から「地震情報／細分区域」の zip を取得して展開する
#      （zip 内のファイル名は Shift_JIS のため、展開ツールによっては文字化けする）
#   2. scripts/build-eew-areas.sh <展開した .shp のパス>
#
# 出典: 気象庁 予報区等GISデータ（気象庁ホームページ利用規約に従う）
set -euo pipefail

src="${1:?usage: build-eew-areas.sh <path/to/地震情報細分区域.shp>}"
out="$(dirname "$0")/../apps/web/public/geo/eew-areas.json"

pnpm exec mapshaper -i "$src" encoding=utf8 \
  -filter-fields code,name \
  -simplify 0.4% weighted keep-shapes \
  -clean \
  -o "$out" format=geojson precision=0.001

ls -l "$out"
