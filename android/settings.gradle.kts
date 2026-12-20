// Kabin Android kabuğu.
// :obd-core saf Kotlin/JVM'dir, her yerde derlenir ve test edilir.
// :app Android SDK ister; yalnızca SDK bulunduğunda (local.properties içinde sdk.dir
// ya da ANDROID_HOME/ANDROID_SDK_ROOT) projeye dahil edilir.
import java.util.Properties

pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
    }
}

rootProject.name = "kabin-android"

fun androidSdkDir(): String? {
    val local = file("local.properties")
    if (local.isFile) {
        val props = Properties()
        local.inputStream().use { props.load(it) }
        props.getProperty("sdk.dir")?.takeIf { it.isNotBlank() }?.let { return it }
    }
    return System.getenv("ANDROID_HOME")?.takeIf { it.isNotBlank() }
        ?: System.getenv("ANDROID_SDK_ROOT")?.takeIf { it.isNotBlank() }
}

val hasAndroidSdk = androidSdkDir() != null
gradle.extra["kabin.hasAndroidSdk"] = hasAndroidSdk

include(":obd-core")
if (hasAndroidSdk) {
    include(":app")
} else {
    logger.lifecycle("Kabin: Android SDK bulunamadı; yalnızca :obd-core derleniyor (:app atlandı).")
}
