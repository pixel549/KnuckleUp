#!/usr/bin/env bash
# Builds a sideloadable APK from ./www (needs Java 11+ and internet the first time, to fetch two jars).
set -e
cd "$(dirname "$0")"
mkdir -p tools build
[ -f tools/apktool.jar ] || curl -L -o tools/apktool.jar https://github.com/iBotPeaches/Apktool/releases/download/v2.10.0/apktool_2.10.0.jar
[ -f tools/uber-apk-signer.jar ] || curl -L -o tools/uber-apk-signer.jar https://github.com/patrickfav/uber-apk-signer/releases/download/v1.3.0/uber-apk-signer-1.3.0.jar
rm -rf apk/assets/www && mkdir -p apk/assets && cp -r www apk/assets/www
# Keep the updater's installed-version value in sync with apktool.yml.
APP_VERSION=$(grep 'versionName:' apk/apktool.yml | awk '{print $2}' | tr -d "'\\\"")
sed -i "s/const CURRENT_VERSION = '[^']*';/const CURRENT_VERSION = '${APP_VERSION}';/" apk/assets/www/update-check.js
java -jar tools/apktool.jar b apk -o build/knuckleup-unsigned.apk
if [ -f tools/knuckleup-practice.keystore ]; then
  java -jar tools/uber-apk-signer.jar -a build/knuckleup-unsigned.apk --ks tools/knuckleup-practice.keystore --ksAlias knuckleup --ksPass "knuckleup-practice-key" --ksKeyPass "knuckleup-practice-key" -o build/out
else
  java -jar tools/uber-apk-signer.jar -a build/knuckleup-unsigned.apk -o build/out
fi
echo; echo "Done: build/out/knuckleup-aligned-debugSigned.apk"
echo "Tip: bump versionCode in apk/apktool.yml before each build, or Android may refuse to update over the old one."
