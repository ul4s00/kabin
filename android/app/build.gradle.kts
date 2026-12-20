import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import javax.inject.Inject

// Kabin Android kabuğu: launcher + WebView (arayüz) + OBD ön plan servisi.
// NOT: Bu modül Android SDK ister; SDK yoksa settings.gradle.kts onu hiç dahil etmez.
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.kabin.shell"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.kabin.shell"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    implementation(project(":obd-core"))
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.webkit:webkit:1.11.0")
}

/**
 * Kök projenin `dist/` çıktısını (npm run build) APK içine `assets/web/` olarak koyar.
 * Arayüz WebViewAssetLoader ile https://appassets.androidplatform.net/assets/web/index.html
 * adresinden açılır.
 */
abstract class CopyWebAssetsTask : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val distFiles: ConfigurableFileCollection

    @get:Internal
    abstract val distDir: DirectoryProperty

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @get:Inject
    abstract val fs: FileSystemOperations

    @TaskAction
    fun copyWeb() {
        val dist = distDir.get().asFile
        if (!File(dist, "index.html").isFile) {
            throw GradleException(
                "Arayüz derlenmemiş: ${dist.absolutePath}/index.html yok. " +
                    "Önce depo kökünde `npm install && npm run build` çalıştırın.",
            )
        }
        fs.sync {
            from(dist)
            into(outputDir.dir("web"))
        }
    }
}

val webDist = rootProject.layout.projectDirectory.dir("../dist")

androidComponents {
    onVariants { variant ->
        val taskName = "copy" + variant.name.replaceFirstChar { it.uppercase() } + "WebAssets"
        val copyTask = tasks.register<CopyWebAssetsTask>(taskName) {
            distDir.set(webDist)
            distFiles.from(webDist)
        }
        variant.sources.assets?.addGeneratedSourceDirectory(copyTask, CopyWebAssetsTask::outputDir)
    }
}
