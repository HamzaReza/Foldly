#!/usr/bin/env bash
# Captures the store screenshots (English) and the four promo clips from the phone, with no taps
# by hand, then composes the screenshots and builds the promo video.
#
# Usage: scripts/capture/capture-store.sh [--dry-run] [--only shots|clips] [--level N]
#        (or `yarn store:capture ...`)
#   --dry-run     print the whole plan (taps, waits, deep links, files, recordings); no adb at all
#   --only shots  only the six screenshots (then compose);  --only clips  only the clips (then build)
#   --level N     play level N instead of the planned pick (scripts/capture/plan.ts)
#
# Needs: the phone (serial eb88d0bf) connected, screen on and unlocked; dist/foldly-shots.apk from
# `yarn preview:shots` (same signing key as the installed preview, so app data is kept). On first
# launch that build seeds the demo player (src/services/demoProgress.ts: levels 1–129 done,
# Sunset paper and Star holes, a 6-day streak, today's daily open).
#
# Safety: scripts/capture/fg.sh runs before every `input` and every screencap / screenrecord start; when
# anything but Foldly's MainActivity is in front the script stops at once (exit 3), with no further
# taps. Navigation is by deep links only; it never taps ads, prices, Shop, account, Next or Reset.
# Demo mode (clean status bar) is always switched off on exit, failure included.
set -euo pipefail

SERIAL=eb88d0bf
PKG=com.foldly.paper.app
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
APK="$REPO/dist/foldly-shots.apk"
SHOTS="$REPO/store-listing/assets/screenshots/raw/en"
CLIPS="$REPO/scripts/promo/raw"
WORK="$REPO/scripts/capture/out"
PLAN="$WORK/plan.json"
FG="$REPO/scripts/capture/fg.sh"
export PATH="/opt/homebrew/bin:$PATH"

DRY=0
ONLY=all
LEVEL_ARGS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --only) ONLY="${2:-}"; shift ;;
    --level) LEVEL_ARGS=(--level "${2:-}"); shift ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done
case "$ONLY" in all | shots | clips) ;; *) echo "--only shots|clips" >&2; exit 2 ;; esac

say() { echo "== $*"; }
adbx() {
  if [ "$DRY" = 1 ]; then echo "  [dry] adb -s $SERIAL $*" >&2; else adb -s "$SERIAL" "$@"; fi
}
wait_s() {
  if [ "$DRY" = 1 ]; then echo "  [dry] wait $1 s"; else sleep "$1"; fi
}
fgcheck() {
  if [ "$DRY" = 1 ]; then echo "  [dry] scripts/capture/fg.sh"; return 0; fi
  local out
  if ! out=$(bash "$FG"); then
    echo "STOP: foreground check failed, focused: ${out:-(none)}" >&2
    exit 3
  fi
}
deeplink() {
  adbx shell am start -W -a android.intent.action.VIEW -d "foldly://$1" "$PKG" >/dev/null
}
cold_open() {
  say "Cold start into foldly://$1"
  adbx shell am force-stop "$PKG"
  deeplink "$1"
  wait_s 7
}
shot() {
  fgcheck
  if [ "$DRY" = 1 ]; then echo "  [dry] screencap -> $1"; return 0; fi
  adb -s "$SERIAL" exec-out screencap -p >"$1"
  echo "  wrote $1"
}
swipe() {
  fgcheck
  adbx shell input swipe "$@"
}

# --- Exit: stop a recording, leave demo mode ---------------------------------------------------
DEMO_ON=0
RECORDING=0
# Do Not Disturb during captures so no heads-up notification covers the app; restored on exit.
ZEN_BEFORE=
cleanup() {
  local code=$?
  if [ "$DRY" = 0 ]; then
    if [ "$RECORDING" = 1 ]; then adb -s "$SERIAL" shell pkill -2 screenrecord >/dev/null 2>&1 || true; fi
    if [ "$DEMO_ON" = 1 ]; then
      adb -s "$SERIAL" shell am broadcast -a com.android.systemui.demo -e command exit >/dev/null 2>&1 || true
      echo "== Demo mode off"
    fi
    if [ -n "$ZEN_BEFORE" ]; then
      if [ "$ZEN_BEFORE" = 0 ]; then adb -s "$SERIAL" shell cmd notification set_dnd off >/dev/null 2>&1 || true; fi
      adb -s "$SERIAL" shell settings put global zen_mode "$ZEN_BEFORE" >/dev/null 2>&1 || true
      echo "== Do Not Disturb restored ($ZEN_BEFORE)"
    fi
  fi
  [ "$code" = 0 ] || echo "capture-store: stopped (exit $code)" >&2
  exit "$code"
}
trap cleanup EXIT
demo_on() {
  say "Demo mode on (clean status bar)"
  adbx shell settings put global sysui_demo_allowed 1
  adbx shell am broadcast -a com.android.systemui.demo -e command enter >/dev/null
  adbx shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 1000 >/dev/null
  adbx shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false >/dev/null
  DEMO_ON=1
  ZEN_BEFORE=$(adb -s "$SERIAL" shell settings get global zen_mode | tr -d '\r')
  adbx shell cmd notification set_dnd on >/dev/null 2>&1 || adbx shell settings put global zen_mode 2
}
demo_off() {
  say "Demo mode off"
  adbx shell am broadcast -a com.android.systemui.demo -e command exit >/dev/null
  DEMO_ON=0
}

# record <name> <seconds>: screenrecord in the background (stops itself at --time-limit).
REC_PID=""
record_start() {
  fgcheck
  say "Recording $1 ($2 s)"
  if [ "$DRY" = 1 ]; then
    echo "  [dry] adb -s $SERIAL shell screenrecord --size 864x1920 --bit-rate 12000000 --time-limit $2 /sdcard/$1  (background)"
    return 0
  fi
  adb -s "$SERIAL" shell screenrecord --size 864x1920 --bit-rate 12000000 --time-limit "$2" "/sdcard/$1" &
  REC_PID=$!
  RECORDING=1
}
record_finish() {
  if [ "$DRY" = 0 ]; then
    wait "$REC_PID" || true
    RECORDING=0
    sleep 1
  fi
  adbx pull "/sdcard/$1" "$CLIPS/$1"
  adbx shell rm -f "/sdcard/$1"
}

# --- Plan ---------------------------------------------------------------------------------------
mkdir -p "$WORK"
say "Planning the gameplay (scripts/capture/plan.ts)"
(cd "$REPO" && npx tsx --tsconfig tsconfig.json scripts/capture/plan.ts "${LEVEL_ARGS[@]+"${LEVEL_ARGS[@]}"}" --out "$PLAN")
LEVEL=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['level'])" "$PLAN")
DRIVE=(node "$REPO/scripts/capture/drive.mjs" --plan "$PLAN" --serial "$SERIAL"
  --shots-dir "$SHOTS" --clips-dir "$CLIPS" --work-dir "$WORK")
[ "$DRY" = 1 ] && DRIVE+=(--dry-run)

# --- Preflight ----------------------------------------------------------------------------------
say "Preflight"
if [ "$DRY" = 0 ]; then
  STATE=$(adb -s "$SERIAL" get-state 2>/dev/null || true)
  if [ "$STATE" != "device" ]; then
    echo "STOP: phone $SERIAL is not connected (get-state: ${STATE:-none}). Plug it in, allow USB debugging." >&2
    exit 1
  fi
  if ! adb -s "$SERIAL" shell dumpsys power | grep -q "mWakefulness=Awake"; then
    echo "STOP: the phone's screen is off. Wake and unlock it, then run again." >&2
    exit 1
  fi
  LOCK=$( (adb -s "$SERIAL" shell dumpsys window; adb -s "$SERIAL" shell dumpsys activity activities) 2>/dev/null |
    grep -iE "mDreamingLockscreen=true|mShowingLockscreen=true|isKeyguardShowing=true|mKeyguardShowing=true|KeyguardShowing=true|mCurrentFocus=.*(Keyguard|NotificationShade)" || true)
  if [ -n "$LOCK" ]; then
    echo "STOP: the phone is locked (keyguard showing). Unlock it, then run again." >&2
    echo "$LOCK" | head -3 >&2
    exit 1
  fi
  if [ ! -f "$APK" ]; then
    echo "STOP: $APK is missing; build it with yarn preview:shots." >&2
    exit 1
  fi
  command -v ffmpeg >/dev/null || { echo "STOP: ffmpeg not found" >&2; exit 1; }
else
  echo "  [dry] adb -s $SERIAL get-state == device; screen awake (dumpsys power); no keyguard (dumpsys window/activity)"
  echo "  [dry] $APK exists: $([ -f "$APK" ] && echo yes || echo 'NO (build it with yarn preview:shots)')"
fi

# --- Install and seed ---------------------------------------------------------------------------
say "Installing $APK (keeps app data)"
adbx install -r "$APK"
say "First launch (applies the demo seed), then a relaunch"
adbx shell am start -W -n "$PKG/$PKG.MainActivity" >/dev/null
wait_s 8
fgcheck
adbx shell am force-stop "$PKG"
adbx shell am start -W -n "$PKG/$PKG.MainActivity" >/dev/null
wait_s 6
fgcheck

demo_on
mkdir -p "$SHOTS" "$CLIPS"

# --- Screenshots --------------------------------------------------------------------------------
if [ "$ONLY" != clips ]; then
  say "Screenshots 1-3: level $LEVEL played by computed taps"
  "${DRIVE[@]}" --mode shots

  say "Screenshot 4: level map"
  cold_open levels
  shot "$SHOTS/4-levels.png"

  say "Screenshot 5: Daily"
  cold_open daily
  shot "$SHOTS/5-daily.png"

  say "Screenshot 6: Themes"
  cold_open themes
  shot "$SHOTS/6-themes.png"
fi

# --- Promo clips --------------------------------------------------------------------------------
if [ "$ONLY" != shots ]; then
  say "Clip 1: level $LEVEL, scheduled taps while recording"
  "${DRIVE[@]}" --mode clip1

  # Clip 2: the level map, still for 1 s, then four slow swipes back through the chapters.
  cold_open levels
  record_start foldly_clip2.mp4 9
  wait_s 1.2
  for _ in 1 2 3 4; do
    swipe 200 1300 880 1300 650
    wait_s 0.8
  done
  record_finish foldly_clip2.mp4

  # Clip 3: from the level map (warm app) into the Daily screen; settled by about 3 s.
  record_start foldly_clip3.mp4 5
  wait_s 0.6
  deeplink daily
  record_finish foldly_clip3.mp4

  # Clip 4: Themes, still for 1 s, then a slow scroll down and part of the way back.
  cold_open themes
  record_start foldly_clip4.mp4 9
  wait_s 1.2
  swipe 540 1900 540 900 3200
  wait_s 0.6
  swipe 540 1100 540 1700 1800
  record_finish foldly_clip4.mp4

  say "Retiming the clip-1 scenes of scripts/promo/scenes.json from the real tap times"
  if [ "$DRY" = 1 ]; then
    echo "  [dry] node scripts/capture/retime-promo.mjs --log $CLIPS/clip1-log.json"
  else
    node "$REPO/scripts/capture/retime-promo.mjs" --log "$CLIPS/clip1-log.json"
  fi
fi

demo_off

# --- Compose and build --------------------------------------------------------------------------
if [ "$DRY" = 1 ]; then
  [ "$ONLY" != clips ] && echo "  [dry] yarn screenshots:compose --locale en"
  [ "$ONLY" != shots ] && echo "  [dry] yarn promo:build"
  say "Dry run done"
  exit 0
fi
cd "$REPO"
if [ "$ONLY" != clips ]; then
  yarn screenshots:compose --locale en
  echo "Raw:      $SHOTS"
  echo "Composed: $REPO/store-listing/assets/screenshots/en"
fi
if [ "$ONLY" != shots ]; then
  yarn promo:build
  echo "Clips:    $CLIPS (clip1-log.json has the tap times)"
  echo "Promo:    $REPO/store-listing/assets/foldly-promo.mp4"
fi
echo "Reveal alternates and calibration captures: $WORK"
