import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Saf Kotlin/JVM OBD çekirdeği: Android'e bağlı değildir, bu yüzden her yerde test edilir.
plugins {
    id("org.jetbrains.kotlin.jvm")
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    testImplementation(kotlin("test-junit5"))
    testImplementation("org.junit.jupiter:junit-jupiter:5.11.4")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.test {
    useJUnitPlatform()
    // TS çekirdeğiyle ortak test vektörleri ve TS tip tanımları (alan adı eşliği için)
    val repoRoot = rootProject.projectDir.parentFile
    systemProperty("kabin.vectors", File(repoRoot, "shared/obd-vectors.json").absolutePath)
    systemProperty("kabin.tsTypes", File(repoRoot, "src/core/types.ts").absolutePath)
    inputs.file(File(repoRoot, "shared/obd-vectors.json"))
    inputs.file(File(repoRoot, "src/core/types.ts"))
    testLogging { events("failed"); exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
}
