# On Hold for Android

A Trusted Web Activity that opens the live web app at https://call.hammerlimbo.site/app full screen, so On Hold on Android is always the same app as the web (the owner's decision, 1 Dec 2026). Package `site.hammerlimbo.onhold`, version 0.4.0 (versionCode 4). Notifications from the web app show as the app's own (notification delegation), and the splash uses the app's dark graphite. Android verifies the app against https://call.hammerlimbo.site/.well-known/assetlinks.json (see SETUP.md, section 8). If a Trusted Web Activity can't be used, it falls back to a Custom Tab. This folder is not a pnpm workspace package, and CI doesn't build it.

Pinned: Android Gradle Plugin 9.5.3, Gradle 9.9.3 (wrapper), `com.google.androidbrowserhelper:androidbrowserhelper:2.8.0`, compileSdk 37.2, targetSdk 36, minSdk 24 (the library's minimum).

## Build

```sh
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew bundleRelease
```

The Android SDK is read from `ANDROID_HOME`, or from `local.properties` (`sdk.dir=...`, gitignored).

The signed bundle lands at `app/build/outputs/bundle/release/app-release.aab`.

## Signing

The release build is signed with the upload key. Gradle reads `~/.config/hammerlimbo/keys/onhold-upload.properties` (keys `storeFile`, `storePassword`, `keyAlias`, `keyPassword`). Set the environment variable `ONHOLD_SIGNING` to the path of another properties file to override it. If the file is missing, the release build stops and names the path. The key and the file stay outside the repository.

## Digital Asset Links

The app declares `asset_statements` for https://onhold.hammerlimbo.site, and the site serves `/.well-known/assetlinks.json` with this package and the upload key's SHA-256 fingerprint. Play App Signing re-signs the app for users with a different key, so add the Play app-signing fingerprint to the site's `assetlinks.json` too once the app is in Play Console.

## Icon provenance

All artwork comes from `apps/web/public/icons`; no other artwork is used.

- `mipmap-*/ic_launcher.png` and `ic_launcher_round.png`: `icon.svg` rendered with `rsvg-convert` at 48, 72, 96, 144 and 192 px.
- `drawable/ic_launcher_foreground.xml`: the amber ring and white box of `icon.svg` as a vector, scaled to 80% to sit in the adaptive-icon safe zone. The adaptive icon's background is graphite `#1c1e21`.
- `drawable-nodpi/splash.png`: a copy of `icon-512.png`, shown on the `#eceeec` splash background.

## Colours

From `apps/web/src/styles/tokens.css`: graphite `#1c1e21` (status bar, navigation bar, icon background) and ground `#eceeec` (splash background).
