#!/usr/bin/env bash
# Generate a deterministic 24s test clip with KNOWN empty regions:
#   0-6s   : static gray + silence        -> idle  (video + audio)
#   6-12s  : motion (testsrc2) + 440Hz    -> active
#   12-18s : static gray + silence        -> idle
#   18-24s : motion (testsrc2) + 440Hz    -> active
# Output: sample.mp4 next to this script (override with $1).
set -euo pipefail

OUT="${1:-$(dirname "$0")/sample.mp4}"

ffmpeg -y \
  -f lavfi -t 6 -i "color=c=0x282828:s=320x240:r=25" \
  -f lavfi -t 6 -i "testsrc2=s=320x240:r=25" \
  -f lavfi -t 6 -i "color=c=0x303030:s=320x240:r=25" \
  -f lavfi -t 6 -i "testsrc2=s=320x240:r=25" \
  -f lavfi -t 6 -i "anullsrc=r=44100:cl=mono" \
  -f lavfi -t 6 -i "sine=frequency=440:sample_rate=44100" \
  -f lavfi -t 6 -i "anullsrc=r=44100:cl=mono" \
  -f lavfi -t 6 -i "sine=frequency=440:sample_rate=44100" \
  -filter_complex "[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0[v];[4:a][5:a][6:a][7:a]concat=n=4:v=0:a=1[a]" \
  -map "[v]" -map "[a]" -pix_fmt yuv420p -c:v libx264 -c:a aac -shortest "$OUT"

echo "wrote $OUT"
