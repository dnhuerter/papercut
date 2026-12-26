#!/bin/bash
# Builds Papercut.app into the project folder. Needs Apple's command line tools (xcode-select --install).
# The app is only the window: scripts, models and the service stay in this folder, and the app remembers where it is.
# Run it again after moving the folder or changing assets/app-icon.svg.
set -euo pipefail
cd "$(dirname "$0")"
folder="$(cd .. && pwd)"
app="$folder/Papercut.app"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

new="$work/Papercut.app"
mkdir -p "$new/Contents/MacOS" "$new/Contents/Resources" "$work/icon.iconset"
swiftc -O main.swift Host.swift Service.swift -o "$new/Contents/MacOS/Papercut"
swiftc icon.swift -o "$work/icon"
"$work/icon" ../assets/app-icon.svg "$work/icon.iconset"
iconutil -c icns "$work/icon.iconset" -o "$new/Contents/Resources/Papercut.icns"
cp Info.plist "$new/Contents/Info.plist"
plutil -insert PapercutFolder -string "$folder" "$new/Contents/Info.plist"
codesign --force --sign - "$new"

rm -rf "$app"
mv "$new" "$app"
touch "$app"  # the Dock and the Finder look at the icon again
echo "Built $app. Drag it into the Dock."
