#!/usr/bin/env bash
# Builds a sideloadable APK from ./www (needs Java 11+ and internet the first time, to fetch two jars).
# READ ../docs/ANDROID_INSTALL_RULES.md BEFORE CHANGING ANYTHING SIGNING- OR PACKAGING-RELATED.
set -euo pipefail
cd "$(dirname "$0")"

# The ONLY signing identity every Knuckle Up release has ever used: uber-apk-signer's built-in debug key ("CN=Android Debug").
# Android refuses to update an installed app ("App not installed") if the new APK is signed with a different key.
EXPECTED_SHA256="1E:08:A9:03:AE:F9:C3:A7:21:51:0B:64:EC:76:4D:01:D3:D0:94:EB:95:41:61:B6:25:44:EA:8F:18:7B:59:53"

mkdir -p tools build
[ -f tools/apktool.jar ] || curl -L -o tools/apktool.jar https://github.com/iBotPeaches/Apktool/releases/download/v2.10.0/apktool_2.10.0.jar
[ -f tools/uber-apk-signer.jar ] || curl -L -o tools/uber-apk-signer.jar https://github.com/patrickfav/uber-apk-signer/releases/download/v1.3.0/uber-apk-signer-1.3.0.jar
rm -rf apk/assets/www && mkdir -p apk/assets && cp -r www apk/assets/www
# Keep the updater's installed-version value in sync with apktool.yml.
APP_VERSION=$(grep 'versionName:' apk/apktool.yml | awk '{print $2}' | tr -d "'\\\"")
if [ -f apk/assets/www/update-check.js ]; then
  sed -i -E "s/const CURRENT_VERSION ?= ?'[^']*';/const CURRENT_VERSION='${APP_VERSION}';/" apk/assets/www/update-check.js www/update-check.js
fi
rm -rf build/out build/knuckleup-unsigned.apk
java -jar tools/apktool.jar b apk -o build/knuckleup-unsigned.apk
# NO --ks / --ksAlias flags here, on purpose: the default (built-in debug) key is the stable identity.
java -jar tools/uber-apk-signer.jar -a build/knuckleup-unsigned.apk -o build/out
APK=$(find build/out -maxdepth 1 -name '*.apk' -print -quit)

# ---- guard rails: fail the build rather than ship an APK that Android will refuse to install over the last one ----
GOT=$(keytool -printcert -jarfile "$APK" | grep 'SHA256:' | head -1 | awk '{print $2}')
if [ "$GOT" != "$EXPECTED_SHA256" ]; then
  echo "ERROR: APK is signed with the wrong key ($GOT)." >&2
  echo "Updates over existing installs would fail with 'App not installed'. See docs/ANDROID_INSTALL_RULES.md" >&2
  exit 1
fi
if ! unzip -v "$APK" resources.arsc | grep -q ' Stored '; then
  echo "ERROR: resources.arsc is compressed in the APK (Android 11+ refuses it). Keep 'resources.arsc' under doNotCompress in apk/apktool.yml." >&2
  exit 1
fi
echo; echo "Done: $APK"
echo "Signing key OK (matches every previous release); resources.arsc stored uncompressed."
echo "Tip: bump versionCode in apk/apktool.yml before each release, or Android may refuse to update over the old one."
