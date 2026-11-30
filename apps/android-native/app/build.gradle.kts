import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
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
        versionCode = 2
        versionName = "0.2.0"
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
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.core.splashscreen)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    // ProcessLifecycleOwner: CallService posts "A person answered" only when the app is not on screen.
    implementation(libs.androidx.lifecycle.process)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.graphics)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.compose.material3.windowsize)
    implementation(libs.androidx.navigation.compose)
    debugImplementation(libs.compose.ui.tooling)

    implementation(libs.kotlinx.serialization.json)

    implementation(libs.kotlinx.coroutines.core)
    // Dispatchers.Main for the app-scoped CallSession (OnHoldApplication).
    implementation(libs.kotlinx.coroutines.android)
    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
}

// Fail early, naming the path only, when a release build has no signing file.
if (!signingFile.isFile && gradle.startParameter.taskNames.any { it.lowercase().contains("release") }) {
    throw GradleException(
        "Release signing file not found: $signingPath. Create it with storeFile, storePassword, " +
            "keyAlias, keyPassword, or point ONHOLD_SIGNING at another file.",
    )
}
