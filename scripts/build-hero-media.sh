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
# Composition D (see section 1-2): globe apex at ~34 % of the height, darkened, side fades, bottom fade 55 % -> 92 %
# (rows below 92 % pure black), BT.709 limited range, tagged on every encode.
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

# --- 1. Composition D (owner-approved 2026-12-03, TradingView-like: the globe sits under the headline and its bottom
# melts into the page). Source 3840x2160, globe centre ~(1920, 1085), radius ~850 px, top of the globe at y ~234.
#   window 1458x820 (16:9) centred on the globe (x = 1191): source rows 0-774 + 45 px padding on top,
#   scaled 1080/820 = 1.317x (<= 1.5x) -> globe radius ~1120 px, arc apex at ~34 % of the height, arc ends ~84 % at the sides.
# The padding must be the exact colour of the source's own space background, measured here (mean RGB of rows 0-199
# over five frames) so there is no seam.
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
GEOMETRY="crop=1458:775:1191:0,pad=1458:820:0:45:color=0x$PAD,scale=1920:1080:flags=lanczos"

# --- 2. Grading + fades, baked into the pixels (no CSS overlay).
# Colour: the source is untagged HD; it is read as BT.709 limited range and every output is written and tagged the same way.
# Darken: slightly lower brightness/saturation, then a curve that pulls the mid-tones (daytime clouds, the blue limb)
# down hard while the brightest values (city lights) stay almost unchanged.
GRADE="eq=brightness=-0.03:saturation=0.85,scale=in_color_matrix=bt709:in_range=tv,format=gbrp,curves=all='0/0 0.30/0.14 0.60/0.38 0.85/0.75 1/1'"
# Mask (multiplied in, so 0 in the mask = exactly 0 in R, G and B):
#   bottom: 1 - smoothstep(0.55 H, 0.92 H, Y)  -> fades from 55 % of the height, rows >= 92 % are pure black
#   sides:  smoothstep(0, 0.18 W, distance to the nearest side edge) -> the arc ends dissolve before the frame edges
#   smoothstep(e0, e1, v) = t^2 (3 - 2t), t = clip((v - e0) / (e1 - e0), 0, 1): zero slope at both ends (no start edge, no banding step)
TB="clip((Y-0.55*H)/(0.37*H),0,1)"; TS="clip(min(X,W-1-X)/(0.18*W),0,1)"
MASK_EXPR="255*(1-($TB)*($TB)*(3-2*($TB)))*(($TS)*($TS)*(3-2*($TS)))"
ffmpeg -v error -y -f lavfi -i "color=white:s=1920x1080:d=1,format=gray,geq=lum='$MASK_EXPR'" -frames:v 1 "$WORK/mask.png"
COMPOSE="[0:v]fps=24,$GEOMETRY,$GRADE[f];[1:v]format=gbrp[m];[f][m]blend=all_mode=multiply:shortest=1"
MASK_IN=(-framerate 24 -loop 1 -i "$WORK/mask.png")
# to_yuv <w> <h>: final size, BT.709 matrix, limited ("tv") range, 4:2:0
to_yuv() { echo "scale=$1:$2:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p"; }
TAGS=(-color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709)

# --- 3. Loop check: the first and the last frame should match (the clip is one full rotation).
loop_ssim() {
  ffmpeg -hide_banner -i "$SRC" -sseof -0.05 -i "$SRC" -frames:v 1 \
    -lavfi "[0:v]select=eq(n\,0),$GEOMETRY,scale=480:-1[a];[1:v]$GEOMETRY,scale=480:-1[b];[a][b]ssim" -f null - 2>&1 | grep -o 'All:[0-9.]*' | tail -1
}
echo "loop check, SSIM first vs last frame: $(loop_ssim)  (1.0 = identical)"

size_of() { stat -c %s "$1"; }

encode_vp9() { # w h crf out
  ffmpeg -v error -y -i "$SRC" "${MASK_IN[@]}" -an -filter_complex "$COMPOSE,$(to_yuv "$1" "$2")[v]" -map "[v]" \
    -c:v libvpx-vp9 -crf "$3" -b:v 0 -row-mt 1 -tile-columns 2 -deadline good -cpu-used 2 -g 240 "${TAGS[@]}" "$4"
}
encode_x264() {
  ffmpeg -v error -y -i "$SRC" "${MASK_IN[@]}" -an -filter_complex "$COMPOSE,$(to_yuv "$1" "$2")[v]" -map "[v]" \
    -c:v libx264 -profile:v high -crf "$3" -preset slow -g 240 "${TAGS[@]}" -movflags +faststart "$4"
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
  ffmpeg -v error -y -i "$SRC" "${MASK_IN[@]}" -filter_complex "$COMPOSE,format=rgb24[v]" -map "[v]" -frames:v 1 -c:v libwebp -quality "$q" "$WORK/poster.webp"
  sz=$(size_of "$WORK/poster.webp"); echo "  poster quality=$q size=$sz (budget $BUDGET_POSTER)"
  [ "$sz" -le "$BUDGET_POSTER" ] && { cp "$WORK/poster.webp" "$OUT/hero-earth-poster.webp"; break; }
  [ "$q" -le 40 ] && { echo "STOP: poster still over budget at quality 40" >&2; exit 2; }
  q=$((q - 10))
done

# --- 4. Bottom check on every encoded video: the last 8 % of the rows must be pure black (Y = 16 in tv range) at
# five points of the clip, so the hero melts into the page with no horizontal line.
bottom_y() { # file seconds -> "mean max" of the raw Y plane, last 8 % of rows
  local w h; IFS=, read -r w h < <(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$1")
  local y0=$(( (h * 92 + 99) / 100 ))
  # extractplanes=y gives the raw luma plane (no range conversion)
  ffmpeg -v error -ss "$2" -i "$1" -frames:v 1 -vf "crop=$w:$((h - y0)):0:$y0,extractplanes=y" -f rawvideo - | od -An -v -tu1 | tr -s ' \n' '\n' | awk 'NF { s += $1; if ($1 > m) m = $1; n++ } END { printf "%.3f %d\n", s / n, m }'
}
bad=0
for f in hero-earth-1920.webm hero-earth-1920.mp4 hero-earth-960.webm hero-earth-960.mp4; do
  echo "  $f tags: $(ffprobe -v error -select_streams v:0 -show_entries stream=color_range,color_space,color_primaries,color_transfer -of csv=p=0 "$OUT/$f")"
  for t in 0 36 72 108 144; do
    read -r mean max < <(bottom_y "$OUT/$f" "$t")
    echo "    t=${t}s last 8 % rows: Y mean=$mean max=$max (16 = black)"
    [ "$max" -le 17 ] || bad=1
  done
done
[ "$bad" -eq 0 ] || { echo "STOP: the bottom of a video is not black" >&2; exit 3; }

echo "done:"; ls -l "$OUT"
