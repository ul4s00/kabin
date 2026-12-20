// Kotlin eklentisi (KGP) ile Android Gradle eklentisi (AGP) aynı sınıf yükleyicide
// olmalı; ikisi de kök buildscript sınıf yoluna konur. AGP yalnızca Android SDK varken
// (yani :app dahilken) eklenir; böylece SDK'sız ortamda Google deposuna hiç gidilmez.
buildscript {
    val hasAndroidSdk = gradle.extra.has("kabin.hasAndroidSdk") &&
        gradle.extra["kabin.hasAndroidSdk"] == true
    repositories {
        if (hasAndroidSdk) google()
        mavenCentral()
        gradlePluginPortal()
    }
    dependencies {
        // Sürümler birlikte sabitlendi: Kotlin 2.1.21 ↔ AGP 8.7.3 ↔ Gradle 8.14.3
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.1.21")
        if (hasAndroidSdk) classpath("com.android.tools.build:gradle:8.7.3")
    }
}
