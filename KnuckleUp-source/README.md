# Knuckle Up! (source)

A fingerboard game: two fingers, one deck, a giant bathroom. HTML5 + Three.js, wrapped in an Android WebView.

## Run / edit
- `www/index.html` opens straight in desktop Chrome (no server needed). Everything is in `www/game.js` (~1100 lines, one IIFE).
- Desktop test keys: **W** kick, **Q/E** angled kick, **A/D** carve, **Space** hold/release = drop/jump, **1-4** the four trick quarters, **Left/Right** spin, **P** pause. Mouse drags work as swipes.
- `window.KU_TEST = true` (set before load) stops the auto loop and exposes `window.KU` for scripted tests (see `test/`, Playwright).

## Build the APK
`./build.sh` (Java 11+). It uses Apktool + uber-apk-signer; there is no Android SDK/Gradle. The app is `apk/smali/.../MainActivity.smali` (a WebView loading `assets/www/index.html`).
Bump `versionCode` in `apk/apktool.yml` each build. **Never change the signing key** and keep `resources.arsc` in `doNotCompress`, or Android says "App not installed": see [`docs/ANDROID_INSTALL_RULES.md`](../docs/ANDROID_INSTALL_RULES.md). `build.sh` enforces both.

## Where things live in game.js
| What | Search for |
|---|---|
| Tuning (kick, flow, jump, focus) | `/* tuning */`, `KICK`, `POP_MIN`, `FOCUS_` |
| Level shapes, rails, letters, goals | `HAMPER`, `KICKER`, `RAILS`, `LETTERS0`, `GOALS0` |
| Trick tree + showcase stunts | `const TREE`, `SHAPES`, `SHOW_POSE` |
| Trick animations | `const ANIM` (pose channels: roll, yaw, pitch, lift, tips, curlF/B, splay, tri, ext) |
| Fingers (3-joint IK), extra fingers, full hand | `makeDigit`, `poseDigit`, `EXTRA`, `HAND`, `HPOSE` |
| Ground swipes / kick / flow | `groundSwipe`, `doKick` |
| Jump + FOCUS (beat-timed slow-mo) | `btnRelease`, `jump`, `perfectRelease`, `startFocus` |
| Air prompts + scoring on completion | `airTap`, `awardNode`, `completeAward`, `stepAirAnims` |
| Landing rules (stack / carry on) | `land`, `STACK_ANGLE` |
| HUD, menus | `drawHUD`, `drawPrompts` |
| Audio (WebAudio funk loop + SFX) | `audioInit`, `SFX` |

Licences: Three.js r149 (MIT, `www/LICENSE-three.txt`), Bangers + Permanent Marker fonts (OFL, in `www/fonts/`).

## Update checker
The Android build checks the latest **published GitHub Release** on startup. It compares the release tag with the installed version and displays an update notice with a link to the release page. It does not treat ordinary commits, branches, or draft/prerelease builds as updates.

To publish an update:
1. Set `versionCode` (increase it) and `versionName` in `apk/apktool.yml` (the build script syncs the checker version into the APK).
2. Build with `./build.sh` (it signs with the one stable key and refuses to produce an APK that can't update an install).
3. Publish a GitHub Release with a matching version tag (for example, `v0.5-hand`) and attach the signed APK.
4. The next launch of an older installed build will notice the release.

Android still requires the player to approve the APK installation.
