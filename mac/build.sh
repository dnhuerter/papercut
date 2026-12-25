#!/bin/bash
# Builds ScriptToPod.app into the ScriptToPod folder. Needs Apple's command line tools (xcode-select --install).
# The app is only the window: scripts, models and the service stay in this folder, and the app remembers where it is.
# Run it again after moving the folder or changing assets/logo.svg.
set -euo pipefail
cd "$(dirname "$0")"
folder="$(cd .. && pwd)"
app="$folder/ScriptToPod.app"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

new="$work/ScriptToPod.app"
mkdir -p "$new/Contents/MacOS" "$new/Contents/Resources" "$work/icon.iconset"
swiftc -O main.swift Host.swift Service.swift -o "$new/Contents/MacOS/ScriptToPod"
swiftc icon.swift -o "$work/icon"
# The logo the other way round, its colour in the letters: Macs set to dark icons make every tile black.
colour="$(sed -nE 's/.*<rect[^>]* fill="(#[0-9a-fA-F]{6})".*/\1/p' ../assets/logo.svg)"
[ -n "$colour" ] || { echo "No colour found in assets/logo.svg" >&2; exit 1; }
sed -E "s/(<rect[^>]* fill=\")[^\"]*/\1#161614/; s/(<path[^>]* fill=\")[^\"]*/\1$colour/" ../assets/logo.svg > "$work/icon.svg"
"$work/icon" "$work/icon.svg" "$work/icon.iconset"
iconutil -c icns "$work/icon.iconset" -o "$new/Contents/Resources/ScriptToPod.icns"
cp Info.plist "$new/Contents/Info.plist"
plutil -insert ScriptToPodFolder -string "$folder" "$new/Contents/Info.plist"
codesign --force --sign - "$new"

rm -rf "$app"
mv "$new" "$app"
touch "$app"  # the Dock and the Finder look at the icon again
echo "Built $app. Drag it into the Dock."
