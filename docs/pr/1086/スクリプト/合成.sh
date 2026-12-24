#!/usr/bin/env bash
# A-29 の実物と同じ形式・長さ・ビットレートの動画と音声を合成する。使用方法: 合成.sh {出力フォルダ}
set -euo pipefail
OUT="${1:?出力フォルダを指定する}"
mkdir -p "$OUT/full" "$OUT/small"
VDUR=(604.6 18.0 48.2 27.8 42.2 47.2 45.9 52.9 41.5 50.5 44.0 53.8 53.5 26.2 35.4 25.6)
VKBPS=(800 2430 2460 2490 1800 2400 2440 2500 2310 2430 2160 2360 2450 2390 2480 1420)
ADUR=(621.9 18.5 50.5 30.1 41.8 52.3 52.6 61.0 39.4 53.6 48.4 51.2 54.7 20.1 40.6 7.8)
video() { # 出力 長さ kbps 番号
  ffmpeg -nostdin -v error -y -f lavfi -i "testsrc2=s=960x540:r=30,hue=h=$(( $4 * 22 )),noise=alls=12:allf=t" \
    -f lavfi -i "sine=f=$(( 200 + $4 * 30 )):r=44100" -t "$2" -c:v libx264 -preset ultrafast -profile:v high -pix_fmt yuv420p \
    -b:v "$3k" -maxrate "$3k" -bufsize "$(( $3 * 2 ))k" -g 250 -c:a aac -b:a 128k -movflags +faststart "$1"
}
audio() { ffmpeg -nostdin -v error -y -f lavfi -i "sine=f=$(( 200 + $3 * 30 )):r=44100" -t "$2" -c:a libmp3lame -b:a 96k "$1"; }
for i in $(seq 0 15); do
  n=$(printf %02d "$i")
  video "$OUT/full/v$n.mp4" "${VDUR[$i]}" "${VKBPS[$i]}" "$i"
  audio "$OUT/full/a$n.mp3" "${ADUR[$i]}" "$i"
  video "$OUT/small/v$n.mp4" 1 300 "$i"
  audio "$OUT/small/a$n.mp3" 1 "$i"
done
