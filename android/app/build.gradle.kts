plugins {
    alias(libs.plugins.android.application)
}

android {
    namespace = "com.openluach.tv"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.openluach.tv"
        minSdk = 24
        targetSdk = 36
        versionCode = 3
        versionName = "0.2.0"
        // Date du dernier commit ; sans historique git (archive ZIP), celle de la construction.
        val commitTime = providers.exec { commandLine("git", "log", "-1", "--format=%ct"); isIgnoreExitValue = true }.standardOutput.asText.get().trim()
        buildConfigField("long", "BUILD_TIME", "${commitTime.ifEmpty { "${System.currentTimeMillis() / 1000}" }}000L")
    }

    // Où chercher les mises à jour ; une autre adresse ne sert qu'aux essais (-PupdateUrl=…).
    defaultConfig.buildConfigField("String", "UPDATE_URL", "\"${providers.gradleProperty("updateUrl").getOrElse("https://openluach.com/mise-a-jour.json")}\"")

    // Le site qui sert la page à distance et son relais (-PremoteSite=… pour les essais).
    defaultConfig.buildConfigField("String", "REMOTE_SITE", "\"${providers.gradleProperty("remoteSite").getOrElse("https://openluach.com")}\"")

    buildFeatures { buildConfig = true }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        // java.time n'existe pas avant Android 8.
        isCoreLibraryDesugaringEnabled = true
    }

    packaging { resources.excludes += setOf("META-INF/INDEX.LIST", "META-INF/io.netty.versions.properties", "META-INF/{AL2.0,LGPL2.1}") }
}

/** Copie les écrans React et les fonds d'openluach dans l'application. */
abstract class CollectScreens : DefaultTask() {
    @get:InputDirectory @get:PathSensitive(PathSensitivity.RELATIVE) abstract val screens: DirectoryProperty
    @get:InputDirectory @get:PathSensitive(PathSensitivity.RELATIVE) abstract val admin: DirectoryProperty
    @get:InputDirectory @get:PathSensitive(PathSensitivity.RELATIVE) abstract val themes: DirectoryProperty
    @get:OutputDirectory abstract val output: DirectoryProperty
    @get:Inject abstract val files: FileSystemOperations

    @TaskAction
    fun run() {
        files.sync {
            into(output)
            from(screens) { into("display") }
            from(admin) { into("admin") }
            from(themes) { into("themes") }
        }
    }
}

val buildScreens = tasks.register<Exec>("buildScreens") {
    description = "Construit les écrans React (web/display)."
    val web = rootDir.resolve("..")
    workingDir = web
    commandLine("pnpm", "--filter", "@openluach/display", "build")
    inputs.dir(web.resolve("web/display/src"))
    inputs.dir(web.resolve("web/display/public"))
    inputs.files(web.resolve("web/display/index.html"), web.resolve("web/display/vite.config.ts"), web.resolve("web/display/package.json"), web.resolve("web/display/tailwind.config.ts"))
    outputs.dir(web.resolve("web/display/dist"))
}

val buildAdmin = tasks.register<Exec>("buildAdmin") {
    description = "Construit l'administration React (web/admin)."
    val web = rootDir.resolve("..")
    workingDir = web
    commandLine("pnpm", "--filter", "@openluach/admin", "build")
    inputs.dir(web.resolve("web/admin/src"))
    inputs.dir(web.resolve("web/admin/public"))
    inputs.dir(web.resolve("web/shared/src"))
    inputs.files(web.resolve("web/admin/index.html"), web.resolve("web/admin/vite.config.ts"), web.resolve("web/admin/package.json"), web.resolve("web/admin/tailwind.config.ts"))
    outputs.dir(web.resolve("web/admin/dist"))
}

val collectScreens = tasks.register<CollectScreens>("collectScreens") {
    dependsOn(buildScreens, buildAdmin)
    screens.set(rootDir.resolve("../web/display/dist"))
    admin.set(rootDir.resolve("../web/admin/dist"))
    themes.set(rootDir.resolve("../assets/themes"))
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(collectScreens, CollectScreens::output)
    }
}

dependencies {
    implementation(project(":board"))
    implementation(libs.coroutines.core)
    coreLibraryDesugaring(libs.desugar)
}
