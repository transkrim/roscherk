#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
arch=${1:-$(uname -m)}
case "$arch" in
  arm64) label=Apple-Silicon ;;
  x86_64) label=Intel ;;
  *) echo "Use arm64 or x86_64" >&2; exit 1 ;;
esac
npm run build
mkdir -p build dist
work=$(mktemp -d "$PWD/build/macos-$arch.XXXXXXXX")
app="$work/Росчерк.app"
bin="$app/Contents/MacOS/Roscherk"
res="$app/Contents/Resources"
mkdir -p "$res" "$app/Contents/MacOS"
cp macos/Info.plist "$app/Contents/"
plutil -lint "$app/Contents/Info.plist"
cp "Росчерк.html" "$res/editor.html"
cp "app/Лицензии.txt" "$res/NOTICE.txt"
cp tests/native.js "$res/self-test.js"
cp macos/AppIcon.icns "$res/"
xcrun swiftc -parse-as-library -swift-version 5 -O -target "$arch-apple-macosx14.0" \
  -sdk "$(xcrun --sdk macosx --show-sdk-path)" macos/main.swift -o "$bin"
test "$(lipo -archs "$bin")" = "$arch"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --deep --strict --verbose=2 "$app"
if [[ "$arch" == "$(uname -m)" ]]; then
  "$bin" --self-test
fi
zip="$PWD/dist/Roscherk-macOS-$label.zip"
ditto -c -k --sequesterRsrc --keepParent "$app" "$zip"
unzip -tq "$zip"
echo "$zip"
