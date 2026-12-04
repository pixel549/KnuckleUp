# Knuckle Up! (source)

A fingerboard game: two fingers, one deck, a giant bathroom. HTML5 + Three.js, wrapped in an Android WebView.

## Run / edit
- `www/index.html` opens straight in desktop Chrome (no server needed). Everything is in `www/game.js` (~1100 lines, one IIFE).
- Desktop test keys: **W** kick, **Q/E** angled kick, **A/D** carve, **Space** hold/release = drop/jump, **1-4** the four trick quarters, **Left/Right** spin, **P** pause. Mouse drags work as swipes.
- **Play** opens a mode selector: **Timed** (two-minute score run) or **Free Roam** (no countdown or time-up). **Level Select** now chooses one of 16 standalone maps; other maps are hidden and movement is bounded to the selected map. Pause freezes the session and timed clock.
- On the ground, draw an inverted-U swipe (up, then curve/back down) to execute a controlled **180° turn**. Airborne left/right swipes remain trick spins.
- The bathroom environment now has tiled wall bands, a smaller framed window, sink basin/faucet, wall cabinet, door, shower fittings/glass, rug and toiletries. Board-footprint height samples improve ground and airborne fixture-edge collision; riding fingers use alternating step motion.
- Touch controls: **left-centre** hold/release = jump; **right-half upward flick** = forward kick; on-air taps/swipes on **either side** trigger trick prompts and spins. Both thumbs are intentionally available while airborne.
- Settings are available from the title screen and pause menu. Gyro steering supports orientation and motion-sensor input, sensitivity presets, inverted tilt, neutral calibration and live sensor diagnostics. Settings persist between launches; touch controls always remain available.
- Riding fingers now use separated tapered phalanges, visible joint creases and nails; the larger showcase hand has wider finger spacing.
- `window.KU_TEST = true` (set before load) stops the auto loop and exposes `window.KU` for scripted tests (see `test/`, Playwright).

## In-game updates
- The title screen includes **CHECK FOR UPDATES**. It checks the latest stable GitHub Release, not unbuilt commits.
- New APKs download through Android Download Manager. Tap the completed-download notification to open Android's package installer and confirm the update.
- Android requires confirmation for sideloaded updates. The first update may ask you to allow Knuckle Up to install apps. No third-party installer app is required.
- Every installable release must increment both `versionCode` and `versionName` in `apk/apktool.yml`.
- Pushing source changes to `main` builds the APK and publishes it as the latest GitHub Release asset. The in-game checker is `www/update-check.js`; its Android download bridge is in `apk/smali/au/jake/knuckleup/MainActivity.smali`.

## Build the APK
`./build.sh` (Java 11+). It uses Apktool + uber-apk-signer; there is no Android SDK/Gradle. The app is `apk/smali/.../MainActivity.smali` (a WebView loading `assets/www/index.html`).
Bump `versionCode` in `apk/apktool.yml` each build. Keep `resources.arsc` in `doNotCompress` (otherwise Android 11+ says "App not installed").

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

## Design briefs
- [Physics, momentum & vertical level pass](docs/PHYSICS_MOMENTUM_VERTICAL_LEVELS.md) — momentum tuning goals, layered collision requirements, a vertical Bathroom prototype, and additional level themes.
- [Expansion level pack: The Big Four](docs/EXPANSION_LEVELS_BIG_FOUR.md) — four connected, high-variety districts with accessible main lines, elevated technical routes, high-risk transfers, goals, and implementation acceptance criteria.
- [16-district mega-park](docs/16_DISTRICT_MEGA_PARK.md) — the Bathroom, first four expansions and eleven additional weird districts with main/technical/high-risk routes.
- [Standalone level split and playability pass](docs/LEVEL_SPLIT_PLAYABILITY.md) — level selection, per-map boundaries, route smoke checks and hands-on acceptance criteria.

Licences: Three.js r149 (MIT, `www/LICENSE-three.txt`), Bangers + Permanent Marker fonts (OFL, in `www/fonts/`).
