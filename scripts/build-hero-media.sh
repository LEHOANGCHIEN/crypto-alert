#!/usr/bin/env bash
# Builds the home hero media (docs/DATA-SOURCES.md "NASA media", decision 7c4 §4) from the NASA SVS "Black Marble 2016"
# rotation video. NOT part of CI or the build: run it by hand when the source changes, commit the outputs.
#
#   SRC=/path/to/BlackMarble_2016_rotate_2160p.mp4 scripts/build-hero-media.sh
#
# Needs ffmpeg (libvpx-vp9, libx264, libwebp). Outputs in frontend/public/media/:
#   hero-earth-1920.webm / .mp4   1920x1080, 24 fps, no audio   (budget 5 MB WebM; 5.5 MB MP4, owner-approved exception)
#   hero-earth-960.webm  / .mp4   960x540,   24 fps, no audio   (budget 2 MB each)
#   hero-earth-poster.webp        first frame, 1920x1080         (budget 250 KB)
# Rules: the clip is never shortened, sped up, below 24 fps or below the stated resolution. Quality (CRF) rises step by
# step until the file fits its budget, but never past CRF 42 (VP9) / 32 (x264): if it still does not fit, the script
# stops and prints the sizes (the owner decides what to give up).
set -euo pipefail

SRC="${SRC:-$HOME/Downloads/BlackMarble_2016_rotate_2160p.mp4}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${OUT:-$ROOT/frontend/public/media}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

command -v ffmpeg >/dev/null || { echo "ffmpeg not found"; exit 1; }
[ -f "$SRC" ] || { echo "source video not found: $SRC"; exit 1; }
mkdir -p "$OUT"

VP9_START=34; VP9_CAP=42; X264_START=26; X264_CAP=32
# Budgets in decimal units (5 MB = 5,000,000 bytes), the stricter reading of the decision.
BUDGET_1920=5000000; BUDGET_960=2000000; BUDGET_POSTER=250000
# owner-approved 2026-12-02: MP4 is the fallback source after WebM (x264 CRF cap stays 32)
BUDGET_1920_MP4=5500000

# --- 1. Crop geometry: 1400 px wide around the globe centre (x = 1220), source rows 0-588 (the top of the globe and
# the horizon arc), then 199 px of padding on top to reach 16:9 (1400x788). The padding must be the exact colour of
# the source's own space background, measured here (mean RGB of rows 0-199 over five frames) so there is no seam.
measure_pad() {
  local sums
  sums=$(ffmpeg -v error -i "$SRC" \
    -vf "select='eq(n,0)+eq(n,1000)+eq(n,2000)+eq(n,3000)+eq(n,4000)',crop=3840:200:0:0,scale=1:1:flags=area,format=rgb24" \
    -vsync 0 -f rawvideo - | od -An -v -tu1 | tr -s ' \n' ' ')
  # sums = "r g b r g b ..." for 5 frames
  # shellcheck disable=SC2086
  set -- $sums
  local n=$(($# / 3)) r=0 g=0 b=0 minr=255 maxr=0
  while [ $# -ge 3 ]; do
    r=$((r + $1)); g=$((g + $2)); b=$((b + $3))
    [ "$1" -lt "$minr" ] && minr=$1
    [ "$1" -gt "$maxr" ] && maxr=$1
    shift 3
  done
  printf 'frames=%d spread(r)=%d ' "$n" "$((maxr - minr))" >&2
  printf '%02x%02x%02x' $((r / n)) $((g / n)) $((b / n))
}
PAD="$(measure_pad)"
echo "measured pad colour (rows 0-199, 5 frames): #$PAD"
BASE="crop=1400:589:1220:0,pad=1400:788:0:199:color=0x$PAD"

# --- 2. Loop check: the first and the last frame should match (the clip is one full rotation).
loop_ssim() {
  ffmpeg -hide_banner -i "$SRC" -sseof -0.05 -i "$SRC" -frames:v 1 \
    -lavfi "[0:v]select=eq(n\,0),$BASE,scale=480:-1[a];[1:v]$BASE,scale=480:-1[b];[a][b]ssim" -f null - 2>&1 | grep -o 'All:[0-9.]*' | tail -1
}
echo "loop check, SSIM first vs last frame: $(loop_ssim)  (1.0 = identical)"

size_of() { stat -c %s "$1"; }

encode_vp9() { # w h crf out
  ffmpeg -v error -y -i "$SRC" -an -vf "$BASE,fps=24,scale=$1:$2:flags=lanczos,format=yuv420p" \
    -c:v libvpx-vp9 -crf "$3" -b:v 0 -row-mt 1 -tile-columns 2 -deadline good -cpu-used 2 -g 240 "$4"
}
encode_x264() {
  ffmpeg -v error -y -i "$SRC" -an -vf "$BASE,fps=24,scale=$1:$2:flags=lanczos,format=yuv420p" \
    -c:v libx264 -profile:v high -crf "$3" -preset slow -g 240 -movflags +faststart "$4"
}

# fit <name> <encoder> <w> <h> <start-crf> <cap-crf> <budget>
fit() {
  local name="$1" enc="$2" w="$3" h="$4" crf="$5" cap="$6" budget="$7" ext="${1##*.}"
  while true; do
    "$enc" "$w" "$h" "$crf" "$WORK/$name"
    local sz; sz=$(size_of "$WORK/$name")
    echo "  $name crf=$crf size=$sz (budget $budget)"
    if [ "$sz" -le "$budget" ]; then cp "$WORK/$name" "$OUT/$name"; return 0; fi
    if [ "$crf" -ge "$cap" ]; then
      echo "STOP: $name is still over budget at the CRF cap ($cap): $sz bytes > $budget. Not shortening, speeding up or lowering the resolution." >&2
      exit 2
    fi
    crf=$((crf + 2)); [ "$crf" -gt "$cap" ] && crf=$cap
    : "$ext"
  done
}

echo "encoding the four videos in parallel ..."
pids=()
fit hero-earth-1920.webm encode_vp9 1920 1080 $VP9_START $VP9_CAP $BUDGET_1920 & pids+=($!)
fit hero-earth-1920.mp4 encode_x264 1920 1080 $X264_START $X264_CAP $BUDGET_1920_MP4 & pids+=($!)
fit hero-earth-960.webm encode_vp9 960 540 $VP9_START $VP9_CAP $BUDGET_960 & pids+=($!)
fit hero-earth-960.mp4 encode_x264 960 540 $X264_START $X264_CAP $BUDGET_960 & pids+=($!)
failed=0
for pid in "${pids[@]}"; do wait "$pid" || failed=1; done
[ "$failed" -eq 0 ] || { echo "at least one video did not fit its budget (see STOP lines above); nothing was shortened or downscaled" >&2; exit 2; }

echo "poster ..."
q=80
while true; do
  ffmpeg -v error -y -i "$SRC" -frames:v 1 -vf "$BASE,scale=1920:1080:flags=lanczos" -c:v libwebp -quality "$q" "$WORK/poster.webp"
  sz=$(size_of "$WORK/poster.webp"); echo "  poster quality=$q size=$sz (budget $BUDGET_POSTER)"
  [ "$sz" -le "$BUDGET_POSTER" ] && { cp "$WORK/poster.webp" "$OUT/hero-earth-poster.webp"; break; }
  [ "$q" -le 40 ] && { echo "STOP: poster still over budget at quality 40" >&2; exit 2; }
  q=$((q - 10))
done

# --- 3. Seam check on the encoded 1920 file: the padded band (rows above y = 273) and the first rows of real picture
# below it must have the same average luma (no horizontal line where the padding meets the source).
band() { ffmpeg -v error -i "$OUT/hero-earth-1920.webm" -frames:v 1 -vf "crop=1920:$2:0:$1,signalstats,metadata=print:file=-" -f null - | grep -E 'YAVG|YMAX' | tr '\n' ' '; echo; }
echo "seam check (y 240-270 = padding | y 276-306 = source top): $(band 240 30) | $(band 276 30)"

echo "done:"; ls -l "$OUT"
