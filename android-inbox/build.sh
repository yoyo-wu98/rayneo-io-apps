#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
tools="$sdk/build-tools/36.0.0"
platform="$sdk/platforms/android-36/android.jar"
mkdir -p build
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/classes" "$stage/dex"
javac --release 8 -encoding UTF-8 -classpath "$platform" -d "$stage/classes" src/cn/local/nodledger/*.java
jar cf "$stage/classes.jar" -C "$stage/classes" .
"$tools/d8" --min-api 27 --lib "$platform" --output "$stage/dex" "$stage/classes.jar"
"$tools/aapt2" link -o "$stage/base.apk" -I "$platform" --manifest AndroidManifest.xml
(cd "$stage/dex" && zip -q "$stage/base.apk" classes.dex)
"$tools/zipalign" -p 4 "$stage/base.apk" "$stage/aligned.apk"
key="${ANDROID_DEBUG_KEYSTORE:-$HOME/.android/debug.keystore}"
if [[ ! -f "$key" ]]; then
  key=build/debug.keystore
  if [[ ! -f "$key" ]]; then
    keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=Android Debug"
  fi
fi
"$tools/apksigner" sign --ks "$key" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out build/inbox.apk "$stage/aligned.apk"
"$tools/apksigner" verify --verbose build/inbox.apk
