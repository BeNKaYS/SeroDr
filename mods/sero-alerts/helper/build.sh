#!/bin/sh
# SeroAlerts.app macOS bildirim yardımcısını derler.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/sero-alerts/bin}
app="$out/SeroAlerts.app"

[ "$(uname -s)" = Darwin ] || { echo "SeroAlerts yalnızca macOS içindir." >&2; exit 1; }
command -v swiftc >/dev/null || { echo "swiftc bulunamadı: xcode-select --install çalıştırın" >&2; exit 1; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/SeroAlerts.app/Contents/MacOS" "$tmp/SeroAlerts.app/Contents/Resources"
swiftc -O -o "$tmp/SeroAlerts.app/Contents/MacOS/SeroAlerts" "$here/main.swift"
cp "$here/Info.plist" "$tmp/SeroAlerts.app/Contents/Info.plist"

# Önce SeroDr özel ikonunu dene, yoksa Herdr.app ikonunu al.
serodr_icon="$here/../../../herdr_lIUEOT6Rlf-ca1a93c51e.icns"
herdr=$(mdfind "kMDItemCFBundleIdentifier == 'dev.herdr.app'" 2>/dev/null | head -n 1 || true)
herdr_icon="${herdr:-/Applications/Herdr.app}/Contents/Resources/Herdr.icns"
if [ -f "$serodr_icon" ]; then
  cp "$serodr_icon" "$tmp/SeroAlerts.app/Contents/Resources/SeroDr.icns"
elif [ -f "$herdr_icon" ]; then
  cp "$herdr_icon" "$tmp/SeroAlerts.app/Contents/Resources/SeroDr.icns"
fi

codesign --force --sign - "$tmp/SeroAlerts.app"

mkdir -p "$out"
rm -rf "$app"
mv "$tmp/SeroAlerts.app" "$app"
echo "Derlendi: $app"
