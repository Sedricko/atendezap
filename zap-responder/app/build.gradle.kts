import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// A MESMA assinatura em todas as versões: é o que deixa a atualização instalar por cima. Repositório privado; guarde uma cópia do .jks.
val assinatura = Properties().apply { file("assinatura.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) } }

android {
    namespace = "app.zapresponder"
    compileSdk = 37

    defaultConfig {
        applicationId = "app.zapresponder"
        minSdk = 29
        targetSdk = 37
        versionCode = 106
        versionName = "0.7.42"
        ndk { abiFilters += "arm64-v8a" }   // o leitor de texto traz bibliotecas para 4 tipos de aparelho (47 MB); os celulares de hoje são todos arm64
    }

    signingConfigs {
        create("zap") {
            storeFile = file(assinatura.getProperty("storeFile", "zapresponder.jks"))
            storePassword = assinatura.getProperty("storePassword")
            keyAlias = assinatura.getProperty("keyAlias")
            keyPassword = assinatura.getProperty("keyPassword")
        }
    }

    buildTypes {
        getByName("debug") { signingConfig = signingConfigs.getByName("zap") }
        getByName("release") {
            signingConfig = signingConfigs.getByName("zap")
            isMinifyEnabled = true   // tira o que não é usado (ícones) — o APK fica pequeno
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    buildFeatures { compose = true; buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2026.09.00")
    implementation(bom)
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material:material-icons-extended:1.7.8")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.webkit:webkit:1.14.0") // "Sonda do Servidor": pôr a captura na página antes do WhatsApp Web
    implementation("com.google.zxing:core:3.5.3") // desenhar o QR de conexão
    implementation("com.google.mlkit:text-recognition:16.0.1") // "Ler Texto em Imagens": leitor de texto dentro do app (sem internet)
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303") // no celular o org.json já vem no Android
}
