import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.roborazzi)
}

// Signing: the upload key is read from a properties file outside the repository
// (storeFile, storePassword, keyAlias, keyPassword). Values are never printed.
val signingPath: String = System.getenv("ONHOLD_SIGNING")
    ?: "${System.getProperty("user.home")}/.config/hammerlimbo/keys/onhold-upload.properties"
val signingFile = File(signingPath)
val signing = Properties()
if (signingFile.isFile) {
    signingFile.inputStream().use { signing.load(it) }
}

android {
    namespace = "site.hammerlimbo.onhold"
    compileSdk {
        version = release(37) {
            minorApiLevel = 2
        }
    }

    defaultConfig {
        applicationId = "site.hammerlimbo.onhold"
        minSdk = 26
        // The level Google Play requires (lint's OldTargetApi warning is expected: 37 is compile-only).
        targetSdk = 36
        versionCode = 5
        versionName = "0.5.0"
    }

    signingConfigs {
        create("release") {
            if (signingFile.isFile) {
                storeFile = file(signing.getProperty("storeFile"))
                storePassword = signing.getProperty("storePassword")
                keyAlias = signing.getProperty("keyAlias")
                keyPassword = signing.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }

    testOptions {
        // Robolectric reads the app's real resources, fonts and assets.
        unitTests.isIncludeAndroidResources = true
    }
}

// Store screenshots (Requirement 10): `./gradlew recordRoborazziDebug` writes them to apps/android-native/store/.
roborazzi {
    outputDir.set(rootProject.layout.projectDirectory.dir("store"))
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.core.splashscreen)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.graphics)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.compose.material3.windowsize)
    implementation(libs.androidx.navigation.compose)
    debugImplementation(libs.compose.ui.tooling)

    implementation(libs.kotlinx.serialization.json)
    // Saved menus and past calls (Requirement 7).
    implementation(libs.androidx.datastore)
    implementation(libs.okhttp)

    implementation(libs.kotlinx.coroutines.core)
    // Dispatchers.Main for the app-scoped CallSession (OnHoldApplication).
    implementation(libs.kotlinx.coroutines.android)
    testImplementation(libs.junit)
    testImplementation(libs.okhttp.mockwebserver)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)
    testImplementation(libs.roborazzi.junit.rule)
    // The empty activity createComposeRule() hosts its content in, for Robolectric tests.
    debugImplementation(libs.compose.ui.test.manifest)
}

// Fail early, naming the path only, when a release build has no signing file.
if (!signingFile.isFile && gradle.startParameter.taskNames.any { it.lowercase().contains("release") }) {
    throw GradleException(
        "Release signing file not found: $signingPath. Create it with storeFile, storePassword, " +
            "keyAlias, keyPassword, or point ONHOLD_SIGNING at another file.",
    )
}
