# On Hold for Android (native)

A Kotlin and Jetpack Compose app that replays the recorded demo call to Cobweb Lane Power and Light, a fictional company, and draws its menu map as the call goes. The agent is simulated, and Join is a simulated join with no audio connection. The app makes no network calls and declares no `INTERNET` permission. Saved menus and past calls stay on the phone, out of backups.

It has four tabs (Call, Saved menus, Past calls and Plans), with the live call full screen above them. When a person answers, an alert with a Join action reaches the lock screen whether the app is open or not. Every launch opens with the web app's 2.8-second splash: a line from your phone to their robot, On Hold's robot working the menu, and the line turning green through to a person. A tap skips it, and with the system's animations removed its final frame shows at once.

**In development, not shipped yet** (1 Dec 2026). Android ships as the trusted web activity in `apps/android`, which is the web app itself. This app will replace it as an update to the same Play listing `site.hammerlimbo.onhold` once it is in step with the web app; its versionCode must then be above the trusted web activity's (4). Version 0.5.0 (versionCode 5), minSdk 26, targetSdk 36, compileSdk 37.2. This folder is not a pnpm workspace package. CI doesn't build it, so everything below is run and checked locally.

## Setup

Every Gradle command runs in `apps/android-native` with Android Studio's JDK:

```sh
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
```

The commands below set `JAVA_HOME` inline as well, so each one can be copied on its own.

The Android SDK is read from `ANDROID_HOME`, or from `local.properties` (`sdk.dir=...`), which is gitignored.

## Lint and test

```sh
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew lint test
```

## Release bundle

```sh
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew bundleRelease
```

The signed bundle lands at `app/build/outputs/bundle/release/app-release.aab`.

## Signing

The release build is signed with the upload key. Gradle reads `~/.config/hammerlimbo/keys/onhold-upload.properties`, with the keys `storeFile`, `storePassword`, `keyAlias` and `keyPassword`. Set `ONHOLD_SIGNING` to the path of another properties file to override it. If the file is missing, any release task stops and names the path. The file and the key stay outside the repository, and the build never prints their values.

## Store screenshots

The Google Play screenshots are rendered from the real screens by Roborazzi on Robolectric, with no phone or emulator: seven states at the exact sizes Play is given, in `store/phone/` (1080×2160), `store/tablet-7/` (1224×2176) and `store/tablet-10/` (1602×2848). The tablets show the wide-window layouts. The states are the Call tab, the live call pressing keys, on hold and the moment a person answers (each caught mid-motion on a frozen clock, so they come out the same every time), a past call's details, Saved menus and Plans. Record them again with:

```sh
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew recordRoborazziDebug
```

A plain test run renders them without writing, and `StoreScreenshotSizeTest` checks every PNG in `store/` has its device's exact pixel size.

## Demo assets

The menu map is built in TypeScript by `packages/menu-map`. Kotlin only draws it. The exporter, added in a later step, writes `app/src/main/assets/demo/recording.json` and `map-views.json`. Run it from the repository root with plain Node 24:

```sh
node scripts/export-android-demo.ts
```

Before it writes anything, it checks that every exported map matches the menu-map library and that no line holds a phone number or a secret. On any failure it exits non-zero and writes nothing.

## Checking the signature

`apksigner` doesn't work on an `.aab`. Android signs app bundles with `jarsigner`, so the bundle is checked with `jarsigner`, and a universal APK built from it is checked with `apksigner`. Run these after `bundleRelease`, in `apps/android-native`. The universal APK task comes from the Android Gradle Plugin and signs with the same release signing config, so no password goes on a command line.

```sh
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
BUILD_TOOLS="$(sed -n 's/^sdk.dir=//p' local.properties)/build-tools/36.0.0"
```

1. Verify the bundle and show its certificate:

   ```sh
   "$JAVA_HOME/bin/jarsigner" -verify -verbose -certs app/build/outputs/bundle/release/app-release.aab
   ```

2. Build a universal APK from the bundle with the same release signing config, then verify it and print the upload certificate's SHA-256 digest. It must match the certificate from step 1.

   ```sh
   JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew :app:packageReleaseUniversalApk
   "$BUILD_TOOLS/apksigner" verify --verbose --print-certs app/build/outputs/apk_from_bundle/release/app-release-universal.apk
   ```

   If this Gradle task is missing, the fallback is `bundletool build-apks --mode=universal` with the same key. bundletool is not installed here.

3. Check the version in the universal APK. It must show `versionCode='5'` and `versionName='0.5.0'`.

   ```sh
   "$BUILD_TOOLS/aapt2" dump badging app/build/outputs/apk_from_bundle/release/app-release-universal.apk | head -1
   ```

## Licences

The app is MIT-licensed, like the rest of the repository. The Archivo font is under the SIL Open Font License, and its text is at `app/src/main/assets/licenses/OFL.txt`.
