import org.gradle.api.GradleException
import org.gradle.api.tasks.Exec
import org.gradle.api.tasks.Sync
import org.gradle.api.tasks.bundling.Zip

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val configuredAppUrl: String = (project.findProperty("APP_URL") as String?)
    ?.trim()
    ?.trimEnd('/')
    ?.takeIf { url ->
        url.startsWith("https://") &&
            !url.contains("ais-dev-", ignoreCase = true) &&
            !url.contains("ais-pre-", ignoreCase = true) &&
            !url.contains("localhost", ignoreCase = true) &&
            !url.contains("127.0.0.1")
    }
    ?: ""

val workspaceRootDir = rootProject.projectDir.parentFile
val webDistDir = workspaceRootDir.resolve("dist")
val bundledAssetsRoot = layout.buildDirectory.dir("generated/bundledAssets")

val buildWebApp by tasks.registering(Exec::class) {
    group = "build"
    description = "Compiles the web application into ../dist before bundling into the Android WebView container."
    workingDir = workspaceRootDir
    val isWindows = System.getProperty("os.name").lowercase().contains("win")
    if (isWindows) {
        commandLine("cmd", "/c", "npm", "run", "build")
    } else {
        commandLine("npm", "run", "build")
    }
}

val bundleAppAssets by tasks.registering(Sync::class) {
    group = "build"
    description = "Bundles the compiled web application assets from ../dist into Android assets/www."
    dependsOn(buildWebApp)
    from(webDistDir) {
        exclude("downloads/**", "**/*.apk", "**/*.zip")
    }
    into(bundledAssetsRoot.map { it.dir("www") })
    doFirst {
        if (!webDistDir.exists() || !webDistDir.resolve("index.html").exists()) {
            throw GradleException(
                "Web assets not found in ${webDistDir.absolutePath}. Ensure 'npm run build' succeeds."
            )
        }
    }
}

android {
    namespace = "com.siddhant.mathematics"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.siddhant.mathematics"
        minSdk = 24
        targetSdk = 35
        versionCode = 2
        versionName = "1.0.1"

        buildConfigField("String", "APP_URL", "\"$configuredAppUrl\"")
    }

    sourceSets {
        getByName("main") {
            assets.srcDir(bundledAssetsRoot)
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            // Release signing via environment variables (never hardcoded); falls back to debug keystore if unset
            val ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            val ksPass = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            val keyAliasEnv = System.getenv("ANDROID_KEY_ALIAS")
            val keyPassEnv = System.getenv("ANDROID_KEY_PASSWORD")
            signingConfig = if (!ksPath.isNullOrBlank() && !ksPass.isNullOrBlank() &&
                !keyAliasEnv.isNullOrBlank() && !keyPassEnv.isNullOrBlank()
            ) {
                signingConfigs.create("release") {
                    storeFile = file(ksPath)
                    storePassword = ksPass
                    keyAlias = keyAliasEnv
                    keyPassword = keyPassEnv
                }
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }
}

tasks.configureEach {
    if (name == "preBuild" ||
        (name.startsWith("merge") && name.endsWith("Assets")) ||
        (name.startsWith("generate") && name.endsWith("Assets"))
    ) {
        dependsOn(bundleAppAssets)
    }
}

val packageReleaseZip by tasks.registering(Zip::class) {
    group = "distribution"
    description = "Compiles the web app, bundles assets, builds the release APK, and packages SiddhantMathematicsClass.zip into dist/."
    dependsOn("assembleRelease")
    val releaseApkDir = layout.buildDirectory.dir("outputs/apk/release")
    from(releaseApkDir) {
        include("*.apk")
        rename { "SiddhantMathematicsClass.apk" }
    }
    archiveFileName.set("SiddhantMathematicsClass.zip")
    destinationDirectory.set(webDistDir)
    doLast {
        val producedZip = archiveFile.get().asFile
        val androidDistDir = rootProject.projectDir.resolve("dist").apply { mkdirs() }
        producedZip.copyTo(androidDistDir.resolve("SiddhantMathematicsClass.zip"), overwrite = true)
        producedZip.copyTo(workspaceRootDir.resolve("SiddhantMathematicsClass.zip"), overwrite = true)
        val builtApk = releaseApkDir.get().asFile.listFiles()?.firstOrNull { it.extension == "apk" }
        if (builtApk != null && builtApk.isFile) {
            builtApk.copyTo(androidDistDir.resolve("SiddhantMathematicsClass.apk"), overwrite = true)
            builtApk.copyTo(workspaceRootDir.resolve("SiddhantMathematicsClass.apk"), overwrite = true)
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
