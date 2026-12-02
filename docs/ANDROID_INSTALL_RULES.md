# Avoiding "App not installed" (read this before touching signing, packaging or versions)

Knuckle Up is sideloaded, so Android's installer is strict and its error is always the same unhelpful
"App not installed". Every cause we have hit is below. `KnuckleUp-source/build.sh` now enforces #1 and #2 and fails the build if they break.

## 1. Signing key must never change  (caused the v0.5 failure)
- Every release so far (0.1 to 0.4) is signed with **uber-apk-signer's built-in debug key**: `CN=Android Debug`,
  SHA-256 `1E:08:A9:03:AE:F9:C3:A7:21:51:0B:64:EC:76:4D:01:D3:D0:94:EB:95:41:61:B6:25:44:EA:8F:18:7B:59:53`.
- Android will only update an installed app if the new APK has the **same signing certificate**. A different key = "App not installed".
- So: **do not** pass `--ks`, generate a keystore, commit a keystore, or switch signing tools/CI secrets. Just run `./build.sh`.
- A phone that already installed an APK signed with a different key (the "Knuckle Up Practice" key from the first 0.5 attempt)
  has to **uninstall once** and reinstall. That wipes localStorage (best score). After that, updates work normally.
- If a new key is ever truly needed, that is a deliberate breaking change: tell Jake first, bump versionCode, expect an uninstall.

## 2. `resources.arsc` must be stored uncompressed (Android 11+)
- `apk/apktool.yml` must keep `resources.arsc` (and `arsc`, `png`, `woff2`) under `doNotCompress`. build.sh checks it.
- The APK must be zipaligned. uber-apk-signer does it. Don't replace it with plain `jarsigner` or `zip`.

## 3. Version rules
- `versionInfo.versionCode` in `apk/apktool.yml` must be **strictly higher** than the installed build (it is an integer; names don't matter). Equal or lower = refused.
- `versionName` feeds the in-app update checker (`www/update-check.js`) and should match the GitHub Release tag, e.g. `0.5-hand` / `v0.5-hand`.

## 4. Don't change identity or minimums
- Package must stay `au.jake.knuckleup`. `minSdkVersion` 24, `targetSdkVersion` 34 (see apktool.yml). Landscape-only activity.
- Adding permissions is fine for updates (INTERNET is used by the update checker).
- Never ship the unsigned APK (`build/knuckleup-unsigned.apk`); the signed file is `build/out/knuckleup-aligned-debugSigned.apk`.

## 5. Checklist for a release
1. Edit `www/`, bump `versionCode` and `versionName` in `apk/apktool.yml`.
2. `cd KnuckleUp-source && ./build.sh` (must print "Signing key OK"). Never edit build.sh's signing lines.
3. Publish a GitHub Release tagged like the versionName and attach `knuckleup-aligned-debugSigned.apk` (rename for clarity if you like).
4. Test: install over the previous version (don't uninstall first). If it says "App not installed", compare
   `keytool -printcert -jarfile <apk>` of both builds, then check versionCode and resources.arsc.

The debug key is public knowledge by design. That is fine for a personal sideload game, but it means this build must never be uploaded to the Play Store.
