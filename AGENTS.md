# Instructions for AI coding agents (Codex, ChatGPT, Claude Code, etc.)

Knuckle Up is an HTML5 (Three.js) game in an Android WebView, built to a sideloadable APK with Apktool, no Android SDK.

**Before changing anything about signing, versions, apktool.yml, build.sh or the CI workflow, read `docs/ANDROID_INSTALL_RULES.md`.**
The short version: never change the signing key (no keystores, no `--ks`), always raise `versionCode`, keep `resources.arsc` uncompressed,
and build only with `KnuckleUp-source/build.sh`, which fails on the mistakes that cause "App not installed".

Game code is `KnuckleUp-source/www/game.js`; see `KnuckleUp-source/README.md` for a map.
