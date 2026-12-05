#!/usr/bin/env bash
# Builds the Foldly promo video (1920x1080, 30 fps, H.264 High + AAC 48 kHz stereo).
#   1. make-layers.mjs -> backgrounds, headline overlays, card masks/rims, intro/outro frames
#   2. one intermediate clip per scene: cropped phone capture as a rounded card over the background
#   3. xfade chain intro -> scenes -> end card
#   4. original synthesised music bed (make-music.mjs) + the app's own fold/punch/win sounds
# Scene timing, headlines, crop and sound cues live in scenes.json (format below).
# Usage: scripts/promo/build-promo.sh   (or `yarn promo:build`; run from anywhere)
#   PROMO_RAW    folder with the phone captures foldly_clip1..4.mp4 (default scripts/promo/raw)
#   PROMO_WORK   scratch folder for layers and scene clips (default scripts/promo/work)
#   PROMO_OUT    output file (default store-listing/assets/foldly-promo.mp4)
#   PROMO_SCENES scene config (default scripts/promo/scenes.json)
# raw/ and work/ are gitignored. The captures are `adb shell screenrecord --size 864x1920` of the
# app (a 1080x2400 screen scaled by 0.8) with the status bar hidden by demo mode; capture.cropTop /
# cropBottom in scenes.json cut the status bar area and the gesture bar away.
#
# scenes.json: fps, transition (xfade seconds), intro / outro (seconds), capture (size + crop),
# audio (music level, final gain in dB, per-sound levels), outroTransition, and scenes[] with
#   id, clip (file in PROMO_RAW), in / out (source seconds), speed (playback factor),
#   hold (seconds to freeze the last frame), headline ("\n" breaks the line, *text* is coral),
#   sub (optional subline), side (card on the "left" / "right"), slide (headline slides in from
#   "left" / "right"), glow (accent colour behind the card), transition (xfade into this scene),
#   crop (optional per-scene override of the capture crop), sfx [{ sound, at (source seconds),
#   volume (optional) }] with sound a file name in assets/sounds without .wav.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
RAW="${PROMO_RAW:-$HERE/raw}"
WORK="${PROMO_WORK:-$HERE/work}"
OUT="${PROMO_OUT:-$REPO/store-listing/assets/foldly-promo.mp4}"
SCENES="${PROMO_SCENES:-$HERE/scenes.json}"
LAYERS="$WORK/layers"
SOUNDS="$REPO/assets/sounds"

cfg() { python3 -c "import json,sys;c=json.load(open(sys.argv[1]));print($1)" "$SCENES"; }
FPS=$(cfg "c['fps']")
XF=$(cfg "c['transition']")

# Every capture must exist and be long enough for the cuts taken from it.
python3 - "$SCENES" "$RAW" <<'PY'
import json, os, subprocess, sys
c = json.load(open(sys.argv[1]))
need = {}
for s in c['scenes']:
    need[s['clip']] = max(need.get(s['clip'], 0), s['out'])
bad = False
for clip, end in sorted(need.items()):
    path = os.path.join(sys.argv[2], clip)
    if not os.path.exists(path):
        print(f'missing capture: {path}', file=sys.stderr); bad = True; continue
    dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]))
    if dur < end:
        print(f'{clip} is {dur:.2f} s, but a scene cuts up to {end} s', file=sys.stderr); bad = True
sys.exit(1 if bad else 0)
PY

mkdir -p "$WORK/scenes" "$LAYERS" "$(dirname "$OUT")"
# Frames left over from a longer intro/outro would leak into the sequences.
find "$LAYERS" -name '*.png' -delete
(cd "$REPO" && node scripts/promo/make-layers.mjs "$LAYERS" "$SCENES")

box() { python3 -c "import json,sys;b=json.load(open(sys.argv[1]))[sys.argv[2]];print(b['x'],b['y'],b['w'],b['h'])" "$LAYERS/layout.json" "$1"; }

# render_scene <id> <duration> <text-slide-dir: -1 from left / 1 from right> <card-source-filter> <inputs...>
# Inputs: 0 background, 1 capture, 2 headline, 3 card mask, 4 card rim. The card-source filter
# reads input 1 and outputs [src].
render_scene() {
  local id=$1 dur=$2 dir=$3 srcfilter=$4
  shift 4
  read -r X Y CW CH < <(box "$id")
  ffmpeg -nostdin -v error -y \
    -loop 1 -framerate "$FPS" -t "$dur" -i "$LAYERS/bg_$id.png" \
    "$@" \
    -filter_complex "
      $srcfilter;
      [src]scale=${CW}:${CH}:flags=lanczos,format=rgba[cv];
      [3:v]format=gray,scale=${CW}:${CH}[m];
      [cv][m]alphamerge[ca];
      [ca][4:v]overlay=0:0:format=auto[card];
      [0:v][card]overlay=x=${X}:y='${Y}+36*pow(1-min(t/0.8\,1)\,3)':eval=frame:shortest=0[b1];
      [2:v]format=rgba,fade=t=in:st=0.3:d=0.6:alpha=1[txt];
      [b1][txt]overlay=x='${dir}*50*pow(1-min(max((t-0.3)/0.7\,0)\,1)\,3)':y=0:eval=frame,format=yuv420p[v]" \
    -map "[v]" -t "$dur" -r "$FPS" -c:v libx264 -preset medium -crf 12 -pix_fmt yuv420p "$WORK/scenes/$id.mp4"
  echo "scene $id done ($dur s)"
}

img() { echo -loop 1 -framerate "$FPS" -t "$2" -i "$LAYERS/$1"; }

# --- Scenes -----------------------------------------------------------------------------------
# One tab-separated line per scene: id, clip, in, out, duration, slide dir, card-source filter.
PLAN=$(python3 - "$SCENES" <<'PY'
import json, sys
c = json.load(open(sys.argv[1]))
fps = c['fps']
for s in c['scenes']:
    cap = {**c['capture'], **s.get('crop', {})}
    w = cap['width'] - cap['cropLeft'] - cap['cropRight']
    h = cap['height'] - cap['cropTop'] - cap['cropBottom']
    crop = f"crop={w}:{h}:{cap['cropLeft']}:{cap['cropTop']}"
    speed = s.get('speed', 1.0)
    hold = s.get('hold', 0)
    dur = round((s['out'] - s['in']) / speed + hold, 3)
    filt = f"[1:v]setpts=(PTS-STARTPTS)/{speed},fps={fps},{crop}"
    if hold > 0:
        filt += f",tpad=stop_mode=clone:stop_duration={hold}"
    filt += '[src]'
    direction = -1 if s.get('slide', 'left') == 'left' else 1
    print('\t'.join(map(str, [s['id'], s['clip'], s['in'], s['out'], dur, direction, filt])))
PY
)

IDS=()
while IFS=$'\t' read -r id clip ss to dur dir filt; do
  render_scene "$id" "$dur" "$dir" "$filt" \
    -ss "$ss" -to "$to" -i "$RAW/$clip" \
    $(img "text_$id.png" "$dur") $(img "mask_$id.png" "$dur") $(img "rim_$id.png" "$dur")
  IDS+=("$id")
done <<<"$PLAN"

# --- Intro / outro from frame sequences ---------------------------------------------------------
ffmpeg -v error -y -framerate "$FPS" -i "$LAYERS/intro_%03d.png" -c:v libx264 -crf 12 -pix_fmt yuv420p "$WORK/scenes/intro.mp4"
ffmpeg -v error -y -framerate "$FPS" -i "$LAYERS/outro_%03d.png" -c:v libx264 -crf 12 -pix_fmt yuv420p "$WORK/scenes/outro.mp4"

# --- Timeline -----------------------------------------------------------------------------------
ORDER=(intro "${IDS[@]}" outro)
# TRANS[i] is the transition into ORDER[i + 1].
read -r -a TRANS <<<"$(cfg "' '.join([s.get('transition','slideleft') for s in c['scenes']] + [c.get('outroTransition','fade')])")"
DURS=()
for s in "${ORDER[@]}"; do
  DURS+=("$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$WORK/scenes/$s.mp4")")
done
# Start time of each scene in the final timeline.
read -r -a STARTS <<<"$(python3 -c "
d=[float(x) for x in '${DURS[*]}'.split()]; t=0; out=[]
for x in d: out.append(round(t,3)); t+=x-$XF
print(' '.join(map(str,out)))")"
TOTAL=$(python3 -c "d=[float(x) for x in '${DURS[*]}'.split()]; print(round(sum(d)-$XF*(len(d)-1),3))")
echo "scene starts: ${STARTS[*]}  total: $TOTAL"

inputs=()
for s in "${ORDER[@]}"; do inputs+=(-i "$WORK/scenes/$s.mp4"); done
fc=""
prev="[0:v]"
for i in $(seq 1 $((${#ORDER[@]} - 1))); do
  fc+="${prev}[$i:v]xfade=transition=${TRANS[$((i - 1))]}:duration=$XF:offset=${STARTS[$i]}[x$i];"
  prev="[x$i]"
done
fc+="${prev}fade=t=out:st=$(python3 -c "print($TOTAL-0.6)"):d=0.6,format=yuv420p[v]"
ffmpeg -v error -y "${inputs[@]}" -filter_complex "$fc" -map "[v]" -r "$FPS" \
  -c:v libx264 -profile:v high -preset slow -crf 18 -pix_fmt yuv420p "$WORK/video_only.mp4"

# --- Audio --------------------------------------------------------------------------------------
node "$HERE/make-music.mjs" "$WORK/music.wav" "$TOTAL"

# Sound cues (source seconds in scenes.json) mapped onto the timeline: name:ms:volume.
SFX=$(python3 - "$SCENES" "${ORDER[*]}" "${STARTS[*]}" <<'PY'
import json, sys
c = json.load(open(sys.argv[1]))
start = dict(zip(sys.argv[2].split(), map(float, sys.argv[3].split())))
levels = c['audio'].get('sfxVolume', {})
out = []
for s in c['scenes']:
    dur = (s['out'] - s['in']) / s.get('speed', 1.0) + s.get('hold', 0)
    for e in s.get('sfx', []):
        local = (e['at'] - s['in']) / s.get('speed', 1.0)
        if not 0 <= local < dur:
            print(f"sfx {e['sound']} at {e['at']} s is outside scene {s['id']}", file=sys.stderr)
            continue
        vol = e.get('volume', levels.get(e['sound'], 0.5))
        out.append(f"{e['sound']}:{int((start[s['id']] + local) * 1000)}:{vol}")
print(' '.join(out))
PY
)
echo "sfx: ${SFX:-none}"

MUSIC_VOL=$(cfg "c['audio']['music']")
GAIN_DB=$(cfg "c['audio']['gainDb']")
ain=(-i "$WORK/music.wav")
afc="[0:a]volume=$MUSIC_VOL[m];"
mix="[m]"
n=1
for e in $SFX; do
  IFS=: read -r name ms vol <<<"$e"
  ain+=(-i "$SOUNDS/$name.wav")
  afc+="[$n:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=$vol,adelay=${ms}|${ms}[e$n];"
  mix+="[e$n]"
  n=$((n + 1))
done
afc+="${mix}amix=inputs=$n:normalize=0:duration=first,afade=t=in:d=0.4,afade=t=out:st=$(python3 -c "print($TOTAL-1.8)"):d=1.8[pre]"
ffmpeg -v error -y "${ain[@]}" -filter_complex "$afc" -map "[pre]" -t "$TOTAL" -ar 48000 -ac 2 "$WORK/mix.wav"

# Fixed gain (no loudnorm: its dynamic mode pushes the music-only parts back up), then a
# look-ahead limiter at -2 dBFS (AAC adds a few tenths on top) so a loud cue never clips.
ffmpeg -v error -y -i "$WORK/mix.wav" \
  -af "volume=${GAIN_DB}dB,alimiter=limit=0.79:attack=2:release=60:level=false,aresample=48000" \
  -ar 48000 -ac 2 "$WORK/mix_final.wav"

# --- Final mux ----------------------------------------------------------------------------------
ffmpeg -v error -y -i "$WORK/video_only.mp4" -i "$WORK/mix_final.wav" \
  -map 0:v -map 1:a -c:v copy \
  -c:a aac -b:a 192k -ar 48000 -ac 2 -shortest -movflags +faststart "$OUT"
echo "wrote $OUT"
ffprobe -v error -show_entries format=duration,size -show_entries stream=codec_name,profile,width,height,r_frame_rate,sample_rate,channels -of compact "$OUT"
