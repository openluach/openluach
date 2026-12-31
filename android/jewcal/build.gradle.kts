// Compile les sources de jewcal telles quelles, sans rien écrire dans son dossier.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

val jewcalDir = rootDir.resolve(providers.gradleProperty("jewcal.dir").get())
val jewcalSources = jewcalDir.resolve("core/src/commonMain/kotlin")
require(jewcalSources.isDirectory) {
    "Sources de jewcal introuvables : $jewcalSources. Réglez jewcal.dir dans android/gradle.properties."
}

kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
    sourceSets.named("main") { kotlin.srcDir(jewcalSources) }
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

dependencies {
    api(libs.kotlinx.datetime)
}
