import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

val keystoreProperties = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) {
        file.inputStream().use { load(it) }
    }
}

android {
    namespace = "com.ltfgroup.acaai"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.ltfgroup.acaai"
        minSdk = 24
        targetSdk = 36
        versionCode = (providers.gradleProperty("ACA_VERSION_CODE")
            .orElse(providers.environmentVariable("ACA_VERSION_CODE"))
            .orNull ?: "230").toInt()
        versionName = providers.gradleProperty("ACA_VERSION_NAME")
            .orElse(providers.environmentVariable("ACA_VERSION_NAME"))
            .orNull ?: "2.3.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86", "x86_64")
        }
        // Backend cloud is mandatory for AI. Never embed a provider API key or local PC URL.
        val acaApiBaseUrl = providers.gradleProperty("ACA_API_BASE_URL")
            .orElse(providers.environmentVariable("ACA_API_BASE_URL"))
            .orElse(providers.gradleProperty("ACA_BASE_URL"))
            .orElse(providers.environmentVariable("ACA_BASE_URL"))
            .orNull?.trim()?.trimEnd('/')
            ?: error("ACA_API_BASE_URL must be set to the deployed ACA.AI HTTPS backend URL.")
        require(acaApiBaseUrl.startsWith("https://") && !acaApiBaseUrl.contains("example.com", ignoreCase = true) && !acaApiBaseUrl.contains(".example", ignoreCase = true) && !acaApiBaseUrl.contains("domain-backend", ignoreCase = true) && !acaApiBaseUrl.contains("your-aca", ignoreCase = true)) {
            "ACA_API_BASE_URL must be the real public HTTPS backend URL."
        }
        require(!Regex("""^https://(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|\[::1\])""", RegexOption.IGNORE_CASE).containsMatchIn(acaApiBaseUrl)) {
            "ACA_API_BASE_URL must not point to a local/private network or desktop."
        }
        buildConfigField("String", "API_BASE_URL", "\"$acaApiBaseUrl\"")
    }

    signingConfigs {
        create("release") {
            val storeFilePath = System.getenv("ACA_KEYSTORE_PATH")
                ?: System.getenv("ACA_STORE_FILE")
                ?: keystoreProperties.getProperty("storeFile")
            val resolvedStorePassword = System.getenv("ACA_KEYSTORE_PASSWORD")
                ?: System.getenv("ACA_STORE_PASSWORD")
                ?: keystoreProperties.getProperty("storePassword")
            val resolvedAlias = System.getenv("ACA_KEY_ALIAS") ?: keystoreProperties.getProperty("keyAlias")
            val resolvedKeyPassword = System.getenv("ACA_KEY_PASSWORD") ?: keystoreProperties.getProperty("keyPassword")
            if (!storeFilePath.isNullOrBlank() && !resolvedStorePassword.isNullOrBlank() && !resolvedAlias.isNullOrBlank() && !resolvedKeyPassword.isNullOrBlank()) {
                storeFile = rootProject.file(storeFilePath)
                storePassword = resolvedStorePassword
                keyAlias = resolvedAlias
                keyPassword = resolvedKeyPassword
            }
            enableV1Signing = true
            enableV2Signing = true
            enableV3Signing = true
            enableV4Signing = false
        }
    }

    splits {
        abi {
            isEnable = true
            reset()
            include("arm64-v8a", "armeabi-v7a", "x86", "x86_64")
            isUniversalApk = true
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.getByName("release")
        }
        debug {
            applicationIdSuffix = ".debug"
            isDebuggable = true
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
        compose = true
        buildConfig = true
    }
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    androidTestImplementation(composeBom)

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("io.coil-kt:coil-compose:2.7.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.6.1")
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
