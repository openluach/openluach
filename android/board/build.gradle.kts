// Le tableau sans Android : calculs d'affichage et serveur local. Se teste sur ordinateur.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

dependencies {
    api(project(":jewcal"))
    api(libs.serialization.json)
    implementation(libs.ktor.server.cio)
    implementation(libs.ktor.server.websockets)
    testImplementation(kotlin("test"))
    testImplementation(libs.ktor.server.test.host)
    testImplementation(libs.ktor.client.websockets)
}

// Lance le serveur sur l'ordinateur, pour travailler l'affichage sans box.
tasks.register<JavaExec>("runBoard") {
    mainClass.set("com.openluach.board.DevServerKt")
    classpath = sourceSets["test"].runtimeClasspath
    args(rootDir.resolve("../web/display/dist").path, rootDir.resolve("../assets/themes").path, rootDir.resolve("../web/admin/dist").path)
    // Port de l'écran et dossier de données, pour ne pas toucher à ceux d'un autre essai.
    args(System.getenv("BOARD_PORT") ?: "8090", System.getenv("BOARD_DATA") ?: "build/board-dev")
}

// Le chemin des classes, pour lancer ce serveur sans Gradle : les tests dans le navigateur s'en servent.
tasks.register("devClasspath") {
    val files = sourceSets["test"].runtimeClasspath
    val out = layout.buildDirectory.file("dev-classpath.txt")
    inputs.files(files)
    outputs.file(out)
    doLast { out.get().asFile.writeText(files.asPath) }
}
