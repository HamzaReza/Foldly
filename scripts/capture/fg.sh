#!/bin/bash
# Prints the focused window; exit 0 only if it is exactly the Foldly MainActivity.
W=$(adb -s eb88d0bf shell dumpsys window | grep -E "mCurrentFocus" | head -1)
echo "$W"
echo "$W" | grep -q "com.foldly.paper.app/com.foldly.paper.app.MainActivity}" 
