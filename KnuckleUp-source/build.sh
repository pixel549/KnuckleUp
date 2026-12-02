#!/usr/bin/env bash
# Builds a sideloadable APK from ./www (needs Java 11+ and internet the first time, to fetch two jars).
set -e
cd "$(dirname "$0")"
mkdir -p tools build
[ -f tools/apktool.jar ] || curl -L -o tools/apktool.jar https://github.com/iBotPeaches/Apktool/releases/download/v2.10.0/apktool_2.10.0.jar
[ -f tools/uber-apk-signer.jar ] || curl -L -o tools/uber-apk-signer.jar https://github.com/patrickfav/uber-apk-signer/releases/download/v1.3.0/uber-apk-signer-1.3.0.jar
rm -rf apk/assets/www && mkdir -p apk/assets && cp -r www apk/assets/www
java -jar tools/apktool.jar b apk -o build/knuckleup-unsigned.apk
java -jar tools/uber-apk-signer.jar -a build/knuckleup-unsigned.apk -o build/out
echo; echo "Done: build/out/knuckleup-aligned-debugSigned.apk"
echo "Tip: bump versionCode in apk/apktool.yml before each build, or Android may refuse to update over the old one."
