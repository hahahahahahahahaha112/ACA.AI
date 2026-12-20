import crypto from 'node:crypto';
import JSZip from 'jszip';

export interface AndroidReleaseInfo {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  compileSdk: number;
  supportedAndroidRange: string;
  abis: string[];
  bundleFileName: string;
  bundleSizeBytes: number;
  bundleSha256: string;
  includedFilesCount: number;
  apkPipeline: {
    universalTarget: string;
    arm64Target: string;
    aabTarget: string;
    offlineFullPackNote: string;
    signingMethod: string;
  };
  compatibilityMatrix: Array<{
    version: string;
    api: string;
    storageBehavior: string;
    permissions: string;
    status: string;
  }>;
  generatedAt: string;
}

const EXACT_V21_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <!-- Media access uses Android system pickers; broad storage permissions are not needed. -->

    <application
        android:allowBackup="false"
        android:fullBackupContent="false"
        android:label="@string/app_name"
        android:icon="@drawable/ic_launcher"
        android:roundIcon="@drawable/ic_launcher"
        android:networkSecurityConfig="@xml/network_security_config"
        android:supportsRtl="true"
        android:theme="@style/Theme.AcaAi"
        android:usesCleartextTraffic="false">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>
    </application>
</manifest>
`;

const PROJECT_FILES: Record<string, string> = {
  'README.md': `# ACA.AI v2.3.0 — Proyek Android (Kotlin + Jetpack Compose + Material 3)

Dikembangkan untuk **LTF GROUP**.

## Pembaruan Utama v2.3.0
1. **Identitas Visual, Tema Terang & Matte Black Dark Mode**:
   - Mode Terang (\`#F4F8FC\` / \`#E8F1FA\`, aksen \`#0B6EF3\`) & Mode Gelap/Matte Black (\`#0D1117\` / \`#141A23\`, aksen \`#3B82F6\`) + opsi ikut sistem.
   - Layar awal bersih bertuliskan **"Hallo"**, ikon aplikasi vektor ACA.AI, dan header aman terhadap \`fontScale\` besar.
2. **Chat AI, Web Search, Lampiran & Image Generation**:
   - Streaming SSE token real-time melalui backend HTTPS; mode Cari Web memakai pencarian aktual dan mengembalikan sumber.
   - Pemilih hingga 4 lampiran (maks. 12 MB per file, 20 MB total) dengan validasi MIME dan ukuran. (\`AcaAiEngine.kt\`).
   - Generator gambar dengan progress, timeout, pembatalan, penanganan \`OutOfMemoryError\`/\`IOException\`, dan penyimpanan aman ke \`MediaStore\` (\`IS_PENDING\` + rollback).
3. **Migrasi Skema & Recent Chats/Threads (\`AcaStorageMigration.kt\`)**:
   - \`schemaVersion = 3\` dengan migrasi aman v1/v2 → v3 tanpa merusak data lama saat upgrade-install APK.
   - Daftar Recent Chats/Threads (judul otomatis, timestamp, pemilihan percakapan tersimpan) dengan fallback reset terisolasi bila JSON korup; status streaming tidak dipulihkan sebagai request aktif.
4. **Keamanan dan ketahanan**:
   - API key hanya berada di backend; HTTPS diwajibkan.
   - Riwayat disimpan atomik, timeout dibatasi, dan kesalahan jaringan ditampilkan secara jelas.
5. **Pengujian**:
   - SchemaMigrationTest.kt, StreamLimitTest.kt, AtomicHistoryStoreTest.kt, serta instrumentation test AcaFlowsTest.kt.

## Build APK Universal Ter-sign
Set ACA_API_BASE_URL to the real public HTTPS URL of the deployed ACA.AI cloud server first. The app no longer depends on a desktop PC or private LAN address. Kredensial layanan AI tetap di server dan tidak pernah ditanam dalam APK.
\`\`\`bash
export ACA_API_BASE_URL="https://domain-backend-anda"
# Gradle 8.11.1, Android SDK API 36, JDK 17, apksigner, dan keystore release wajib tersedia.
./scripts/build-release.sh
\`\`\`
`,

  'android-app/settings.gradle.kts': `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "ACA.AI"
include(":app")
`,

  'android-app/build.gradle.kts': `plugins {
    id("com.android.application") version "8.10.1" apply false
    id("org.jetbrains.kotlin.android") version "2.1.20" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.20" apply false
    id("org.jetbrains.kotlin.plugin.serialization") version "2.1.20" apply false
}
`,

  'android-app/gradle.properties': `org.gradle.jvmargs=-Xmx4096m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true
kotlin.code.style=official
`,

  'android-app/app/build.gradle.kts': `import java.util.Properties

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
        versionCode = 230
        versionName = "2.3.0"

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
            .orNull?.trim()?.trimEnd('/')
            ?: error("ACA_API_BASE_URL must be set to the deployed ACA.AI HTTPS backend URL.")
        require(acaApiBaseUrl.startsWith("https://") && !acaApiBaseUrl.contains("example.com", ignoreCase = true) && !acaApiBaseUrl.contains(".example", ignoreCase = true) && !acaApiBaseUrl.contains("domain-backend", ignoreCase = true) && !acaApiBaseUrl.contains("your-aca", ignoreCase = true)) {
            "ACA_API_BASE_URL must be the real public HTTPS backend URL."
        }
        require(!Regex("""^https://(localhost|127\\.|10\\.|192\\.168\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.|\\[::1\\])""", RegexOption.IGNORE_CASE).containsMatchIn(acaApiBaseUrl)) {
            "ACA_API_BASE_URL must not point to a local/private network or desktop."
        }
        buildConfigField("String", "API_BASE_URL", "\\"$acaApiBaseUrl\\"")
    }

    signingConfigs {
        create("release") {
            val storeFilePath = System.getenv("ACA_KEYSTORE_PATH") ?: keystoreProperties.getProperty("storeFile")
            val resolvedStorePassword = System.getenv("ACA_KEYSTORE_PASSWORD") ?: keystoreProperties.getProperty("storePassword")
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
`,

  'android-app/app/proguard-rules.pro': `# ACA.AI v2.3.0 R8 / ProGuard rules
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod
-keepclassmembers class com.ltfgroup.acaai.model.** { *; }
-keepclassmembers class com.ltfgroup.acaai.data.** { *; }
-keep,allowobfuscation,allowshrinking class kotlinx.serialization.json.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
`,

  'android-app/app/src/main/AndroidManifest.xml': EXACT_V21_MANIFEST,

  'android-app/app/src/main/res/xml/network_security_config.xml': `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>
`,

  'android-app/app/src/main/res/xml/file_paths.xml': `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="shared_cache" path="exports/" />
    <cache-path name="upload_cache" path="uploads/" />
    <files-path name="internal_backups" path="backups/" />
    <external-files-path name="media_exports" path="Pictures/ACA.AI/" />
    <files-path name="legacy_media_exports" path="Pictures/ACA.AI/" />
</paths>
`,

  'android-app/app/src/main/res/values/strings.xml': `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">ACA.AI</string>
    <string name="brand_subtitle">BY LTF GROUP</string>
    <string name="initial_greeting">Hallo</string>
    <string name="permission_denied_settings_hint">Izin ditolak permanen. Buka Pengaturan Aplikasi untuk mengaktifkan izin yang diperlukan.</string>
</resources>
`,

  'android-app/app/src/main/res/drawable/ic_launcher.xml': `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#0B6EF3" android:pathData="M54,4A50,50 0,1 0,54 104A50,50 0,1 0,54 4" />
    <path android:fillColor="#FFFFFF" android:pathData="M29,76L48,30Q50,25 54,25Q58,25 60,30L79,76L67,76L54,44L41,76Z" />
    <path android:fillColor="#7DE3D1" android:pathData="M45,62L63,62L67,72L41,72Z" />
</vector>
`,

  'android-app/app/src/main/res/values/themes.xml': `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.AcaAi" parent="android:Theme.Material.Light.NoActionBar">
        <item name="android:statusBarColor">#F4F8FC</item>
        <item name="android:navigationBarColor">#FFFFFF</item>
        <item name="android:windowLightStatusBar">true</item>
    </style>
</resources>
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/MainActivity.kt': `package com.ltfgroup.acaai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ltfgroup.acaai.ui.AcaApp
import com.ltfgroup.acaai.ui.AcaViewModel
import com.ltfgroup.acaai.ui.theme.AcaTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val vm: AcaViewModel = viewModel()
            val themeMode = vm.themeMode.collectAsStateWithLifecycle().value
            AcaTheme(themeMode = themeMode) {
                AcaApp(vm = vm)
            }
        }
    }
}
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/model/AcaModels.kt': `package com.ltfgroup.acaai.model

import kotlinx.serialization.Serializable
import java.util.UUID

@Serializable
enum class MessageType { TEXT, IMAGE_GEN, ATTACHMENT, SYSTEM }

@Serializable
enum class ThemeMode { LIGHT, DARK, SYSTEM }

@Serializable
data class ChatAttachmentInfo(
    val name: String,
    val mimeType: String,
    val sizeBytes: Long
)

@Serializable
data class ChatMessage(
    val id: String = UUID.randomUUID().toString(),
    val isUser: Boolean,
    val type: MessageType = MessageType.TEXT,
    val text: String,
    val imageUrls: List<String> = emptyList(),
    val attachments: List<ChatAttachmentInfo> = emptyList(),
    val timestamp: Long = System.currentTimeMillis(),
    val isStreaming: Boolean = false,
    val progress: Float? = null
)

@Serializable
data class ChatThread(
    val id: String = UUID.randomUUID().toString(),
    val title: String,
    val messages: List<ChatMessage> = emptyList(),
    val pinned: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)

@Serializable
data class PersistedAppState(
    val schemaVersion: Int = 3,
    val themeMode: ThemeMode = ThemeMode.LIGHT,
    val activeThreadId: String? = null,
    val threads: List<ChatThread> = emptyList()
)
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/ui/theme/Theme.kt': `package com.ltfgroup.acaai.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import com.ltfgroup.acaai.model.ThemeMode

// Light Theme Tokens
val AcaLightBg = Color(0xFFF4F8FC)
val AcaLightSurfaceAlt = Color(0xFFE8F1FA)
val AcaLightSurface = Color(0xFFFFFFFF)
val AcaLightAccent = Color(0xFF0B6EF3)
val AcaLightText = Color(0xFF0C264F)
val AcaLightMuted = Color(0xFF5A6D85)
val AcaLightBorder = Color(0xFFD2E2F2)

// Matte Black Dark Theme Tokens
val AcaDarkBg = Color(0xFF0D1117)
val AcaDarkSurface = Color(0xFF141A23)
val AcaDarkSurfaceAlt = Color(0xFF1B2330)
val AcaDarkAccent = Color(0xFF3B82F6)
val AcaDarkText = Color(0xFFF0F6FC)
val AcaDarkMuted = Color(0xFF93A4BA)
val AcaDarkBorder = Color(0xFF263142)

private val AcaLightColors = lightColorScheme(
    primary = AcaLightAccent,
    secondary = Color(0xFF14A3E6),
    background = AcaLightBg,
    surface = AcaLightSurface,
    surfaceVariant = AcaLightSurfaceAlt,
    onPrimary = Color.White,
    onBackground = AcaLightText,
    onSurface = Color(0xFF162233),
    onSurfaceVariant = AcaLightMuted,
    outline = AcaLightBorder
)

private val AcaDarkColors = darkColorScheme(
    primary = AcaDarkAccent,
    secondary = Color(0xFF60A5FA),
    background = AcaDarkBg,
    surface = AcaDarkSurface,
    surfaceVariant = AcaDarkSurfaceAlt,
    onPrimary = Color.White,
    onBackground = AcaDarkText,
    onSurface = Color(0xFFE6EEF8),
    onSurfaceVariant = AcaDarkMuted,
    outline = AcaDarkBorder
)

@Composable
fun AcaTheme(
    themeMode: ThemeMode = ThemeMode.LIGHT,
    content: @Composable () -> Unit
) {
    val useDark = when (themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    MaterialTheme(
        colorScheme = if (useDark) AcaDarkColors else AcaLightColors,
        content = content
    )
}
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/network/AcaAiEngine.kt': `package com.ltfgroup.acaai.network

import android.content.Context
import com.ltfgroup.acaai.BuildConfig
import com.ltfgroup.acaai.security.LogSanitizer
import com.ltfgroup.acaai.data.AcaIoRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.ByteArrayInputStream
import java.io.IOException
import android.util.Base64
import java.util.concurrent.TimeUnit

/**
 * Engine streaming SSE real-time & image generation melalui proxy backend HTTPS.
 * Tidak menanam API key rahasia di klien APK dan tidak membuat klaim eksekusi fisik palsu.
 */
data class AiAttachmentPayload(
    val name: String,
    val mimeType: String,
    val dataBase64: String,
    val sizeBytes: Long
)

object AcaAiEngine {
    private val json = Json { ignoreUnknownKeys = true }
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(150, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .callTimeout(175, TimeUnit.SECONDS)
        .build()

    fun streamChat(
        prompt: String,
        history: List<Pair<String, String>> = emptyList(),
        mode: String = "chat",
        attachments: List<AiAttachmentPayload> = emptyList(),
        baseUrl: String = BuildConfig.API_BASE_URL
    ): Flow<String> = flow {
        val safeMode = if (mode in setOf("chat", "code", "summarize", "web")) mode else "chat"
        val bodyJson = buildJsonObject {
            put("message", prompt)
            put("mode", safeMode)
            put("stream", true)
            put("history", buildJsonArray {
                history.takeLast(10).forEach { (role, text) ->
                    add(buildJsonObject {
                        put("role", if (role == "assistant") "assistant" else "user")
                        put("text", text.take(4000))
                    })
                }
            })
            put("attachments", buildJsonArray {
                attachments.forEach { attachment ->
                    add(buildJsonObject {
                        put("name", attachment.name)
                        put("mimeType", attachment.mimeType)
                        put("dataBase64", attachment.dataBase64)
                    })
                }
            })
        }.toString()
        val req = Request.Builder()
            .url("\${baseUrl.trimEnd('/')}/api/chat")
            .post(bodyJson.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        val accumulated = StringBuilder()
        val call = client.newCall(req)
        val cancelHandle = currentCoroutineContext()[Job]?.invokeOnCompletion { cause ->
            if (cause is CancellationException) call.cancel()
        }
        try {
            call.execute().use { res ->
                if (!res.isSuccessful) {
                    val errorBody = res.body?.string().orEmpty()
                    val serverMessage = runCatching {
                        json.parseToJsonElement(errorBody).jsonObject["error"]?.jsonPrimitive?.contentOrNull
                    }.getOrNull()
                    throw IOException(serverMessage ?: "Layanan AI mengembalikan HTTP \${res.code}.")
                }
                val contentType = res.header("Content-Type").orEmpty()
                if (contentType.contains("application/json", ignoreCase = true)) {
                    val rawResponse = res.body?.string().orEmpty()
                    val responseText = runCatching {
                        json.parseToJsonElement(rawResponse).jsonObject["text"]?.jsonPrimitive?.contentOrNull
                    }.getOrNull().orEmpty()
                    if (responseText.isNotBlank()) {
                        accumulated.append(responseText)
                        emit(responseText)
                    }
                } else {
                    val source = res.body?.source() ?: throw IOException("Stream kosong dari server.")
                    while (!source.exhausted()) {
                        val line = source.readUtf8Line() ?: break
                        if (!line.startsWith("data:")) continue
                        val raw = line.removePrefix("data:").trim()
                        if (raw.isEmpty()) continue
                        val obj = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrNull() ?: continue
                        val type = obj["type"]?.jsonPrimitive?.content
                        if (type == "delta") {
                            val delta = obj["text"]?.jsonPrimitive?.content.orEmpty()
                            if (delta.isNotEmpty()) {
                                accumulated.append(delta)
                                emit(accumulated.toString())
                            }
                        } else if (type == "error") {
                            throw IOException(LogSanitizer.sanitize(obj["error"]?.jsonPrimitive?.content))
                        }
                    }
                }
                }
            if (accumulated.isBlank()) throw IOException("AI selesai tanpa mengirim jawaban. Coba lagi.")
        } catch (e: IOException) {
            currentCoroutineContext().ensureActive()
            throw IOException(LogSanitizer.sanitize(e.message))
        } finally {
            cancelHandle?.dispose()
        }
    }.flowOn(Dispatchers.IO)

    suspend fun generateImage(
        context: Context,
        prompt: String,
        baseUrl: String = BuildConfig.API_BASE_URL,
        onProgress: (Float) -> Unit
    ): Result<String> = withContext(Dispatchers.IO) {
        try {
            onProgress(0.2f)
            val bodyJson = "{\\"prompt\\":\${jsonQuote(prompt)}}"
            val req = Request.Builder()
                .url("\${baseUrl.trimEnd('/')}/api/generate-image")
                .post(bodyJson.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            val call = client.newCall(req)
            val cancelHandle = currentCoroutineContext()[Job]?.invokeOnCompletion { cause ->
                if (cause is CancellationException) call.cancel()
            }
            try {
            call.execute().use { res ->
                val raw = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    val serverMessage = runCatching {
                        json.parseToJsonElement(raw).jsonObject["error"]?.jsonPrimitive?.contentOrNull
                    }.getOrNull()
                    return@withContext Result.failure(IOException(serverMessage ?: "Gagal membuat gambar (HTTP \${res.code})."))
                }
                onProgress(0.75f)
                val obj = json.parseToJsonElement(raw).jsonObject
                val dataUrl = obj["imageUrl"]?.jsonPrimitive?.content
                    ?: return@withContext Result.failure(IOException("Server tidak mengirim data gambar."))
                val b64 = dataUrl.substringAfter("base64,", "")
                if (b64.isEmpty()) {
                    return@withContext Result.failure(IOException("Format gambar tidak valid."))
                }
                val mimeType = obj["mimeType"]?.jsonPrimitive?.contentOrNull
                    ?: dataUrl.substringAfter("data:", "image/png").substringBefore(';').ifBlank { "image/png" }
                val extension = when (mimeType.lowercase()) {
                    "image/jpeg" -> "jpg"
                    "image/webp" -> "webp"
                    "image/png" -> "png"
                    else -> "img"
                }
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                val io = AcaIoRepository(context)
                val uri = io.downloadToPublic(
                    source = ByteArrayInputStream(bytes),
                    displayName = "ACA_IMG_\${System.currentTimeMillis()}.$extension",
                    mimeType = mimeType,
                    maxBytes = 25L * 1024L * 1024L
                ).getOrThrow()
                onProgress(1.0f)
                Result.success(uri.toString())
            }
            } finally {
                cancelHandle?.dispose()
            }
        } catch (_: OutOfMemoryError) {
            Result.failure(RuntimeException("Memori perangkat tidak cukup untuk memproses gambar ini."))
        } catch (e: Exception) {
            currentCoroutineContext().ensureActive()
            Result.failure(IOException(LogSanitizer.sanitize(e.message)))
        }
    }

    private fun jsonQuote(value: String): String {
        val escaped = value
            .replace("\\\\", "\\\\\\\\")
            .replace("\\"", "\\\\\\"")
            .replace("\\n", "\\\\n")
            .replace("\\r", "\\\\r")
        return "\\"$escaped\\""
    }
}
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/data/AcaStorageMigration.kt': `package com.ltfgroup.acaai.data

import com.ltfgroup.acaai.model.ChatMessage
import com.ltfgroup.acaai.model.ChatAttachmentInfo
import com.ltfgroup.acaai.model.ChatThread
import com.ltfgroup.acaai.model.PersistedAppState
import com.ltfgroup.acaai.model.ThemeMode
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.contentOrNull
import java.io.File

data class MigrationOutcome(
    val state: PersistedAppState,
    val migrated: Boolean,
    val isolatedReset: Boolean
)

/**
 * Migrasi skema riwayat percakapan v1 / v2 -> v3 secara aman saat upgrade-install APK.
 * Jika payload korup, lakukan reset terisolasi tanpa crash.
 */
object AcaStorageMigration {
    const val CURRENT_SCHEMA = 3
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    fun migrate(rawJson: String?, nowEpochMs: Long = System.currentTimeMillis()): MigrationOutcome {
        if (rawJson.isNullOrBlank()) {
            return MigrationOutcome(PersistedAppState(schemaVersion = CURRENT_SCHEMA), migrated = false, isolatedReset = false)
        }
        return runCatching {
            val root = json.parseToJsonElement(rawJson).jsonObject
            val version = root["schemaVersion"]?.jsonPrimitive?.intOrNull ?: 1
            if (version >= CURRENT_SCHEMA) {
                val decoded = json.decodeFromString(PersistedAppState.serializer(), rawJson)
                MigrationOutcome(decoded, migrated = false, isolatedReset = false)
            } else {
                // Legacy v1/v2 flat messages -> bungkus menjadi thread Recent Chats
                val legacyMsgs = root["messages"]?.jsonArray?.mapNotNull { el ->
                    runCatching {
                        val o = el.jsonObject
                        ChatMessage(
                            isUser = o["role"]?.jsonPrimitive?.content == "user",
                            text = o["text"]?.jsonPrimitive?.content.orEmpty(),
                            timestamp = nowEpochMs
                        )
                    }.getOrNull()
                }.orEmpty()
                val title = legacyMsgs.firstOrNull { it.isUser }?.text?.take(42)?.ifBlank { "Obrolan Lama" } ?: "Obrolan Lama"
                val threads = if (legacyMsgs.isEmpty()) emptyList() else listOf(
                    ChatThread(title = title, messages = legacyMsgs, createdAt = nowEpochMs, updatedAt = nowEpochMs)
                )
                MigrationOutcome(
                    state = PersistedAppState(
                        schemaVersion = CURRENT_SCHEMA,
                        themeMode = ThemeMode.LIGHT,
                        activeThreadId = threads.firstOrNull()?.id,
                        threads = threads
                    ),
                    migrated = true,
                    isolatedReset = false
                )
            }
        }.getOrElse {
            MigrationOutcome(
                state = PersistedAppState(schemaVersion = CURRENT_SCHEMA),
                migrated = false,
                isolatedReset = true
            )
        }
    }

    fun saveStateAtomic(storageDir: File, state: PersistedAppState): Result<String> {
        val store = AtomicHistoryStore(storageDir)
        return store.writeAtomic(json.encodeToString(state))
    }
}
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/security/LogSanitizer.kt': `package com.ltfgroup.acaai.security

object LogSanitizer {
    private val secretRegex = Regex("""(AIza|sk-|Bearer\\s+)[A-Za-z0-9._-]+""", RegexOption.IGNORE_CASE)
    private val unixPathRegex = Regex("/[A-Za-z0-9._/-]{12,}")

    fun sanitize(input: String?, maxLength: Int = 220): String {
        if (input.isNullOrBlank()) return "Terjadi gangguan tak terduga."
        return input.replace(secretRegex, "[redacted]")
            .replace(unixPathRegex, "[path]")
            .lineSequence().firstOrNull().orEmpty().trim().take(maxLength)
            .ifBlank { "Terjadi gangguan tak terduga." }
    }
}
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/data/AtomicHistoryStore.kt': `package com.ltfgroup.acaai.data

import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

class AtomicHistoryStore(private val storageDir: File) {
    private val dataFile = File(storageDir, "aca_chat_history.json")
    private val checksumFile = File(storageDir, "aca_chat_history.sha256")
    private val tempDataFile = File(storageDir, "aca_chat_history.json.tmp")
    private val tempChecksumFile = File(storageDir, "aca_chat_history.sha256.tmp")

    @Synchronized
    fun writeAtomic(jsonContent: String): Result<String> = runCatching {
        if (!storageDir.exists()) storageDir.mkdirs()
        val bytes = jsonContent.toByteArray(Charsets.UTF_8)
        val digest = sha256Hex(bytes)

        FileOutputStream(tempDataFile).use { stream ->
            stream.write(bytes)
            stream.fd.sync()
        }
        FileOutputStream(tempChecksumFile).use { stream ->
            stream.write(digest.toByteArray(Charsets.UTF_8))
            stream.fd.sync()
        }

        replaceAtomic(tempDataFile, dataFile)
        replaceAtomic(tempChecksumFile, checksumFile)
        digest
    }

    @Synchronized
    fun readVerified(): Result<String> = runCatching {
        if (!dataFile.exists()) return@runCatching ""
        val bytes = dataFile.readBytes()
        if (checksumFile.exists()) {
            val expected = checksumFile.readText(Charsets.UTF_8).trim()
            val actual = sha256Hex(bytes)
            check(expected.equals(actual, ignoreCase = true)) {
                "Checksum riwayat tidak cocok; data lokal mungkin rusak."
            }
        }
        String(bytes, Charsets.UTF_8)
    }

    private fun replaceAtomic(src: File, dst: File) {
        if (dst.exists() && !dst.delete()) {
            src.copyTo(dst, overwrite = true)
            src.delete()
        } else {
            check(src.renameTo(dst)) { "Gagal mengganti file secara atomik." }
        }
    }

    companion object {
        fun sha256Hex(bytes: ByteArray): String {
            val md = MessageDigest.getInstance("SHA-256")
            return md.digest(bytes).joinToString("") { "%02x".format(it) }
        }
    }
}
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/data/AcaIoRepository.kt': `package com.ltfgroup.acaai.data

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.MediaStore
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream

object StreamCopyGuard {
    fun copyWithByteLimit(input: InputStream, output: OutputStream, maxBytes: Long): Long {
        val buffer = ByteArray(8192)
        var total = 0L
        while (true) {
            val read = input.read(buffer)
            if (read == -1) break
            total += read
            if (total > maxBytes) {
                throw IllegalArgumentException("Ukuran stream melebihi batas maksimum.")
            }
            output.write(buffer, 0, read)
        }
        output.flush()
        return total
    }
}

class AcaIoRepository(private val context: Context) {
    private val maxCacheBytes = 40L * 1024L * 1024L

    fun hasEnoughSpace(requiredBytes: Long): Boolean {
        val dir = context.getExternalFilesDir(null) ?: context.filesDir
        val stat = StatFs(dir.path)
        return stat.availableBytes > requiredBytes + (4L * 1024L * 1024L)
    }

    suspend fun downloadToPublic(
        source: InputStream,
        displayName: String,
        mimeType: String,
        maxBytes: Long = 100L * 1024L * 1024L,
        relativeSubDir: String = Environment.DIRECTORY_DOWNLOADS
    ): Result<Uri> = withContext(Dispatchers.IO) {
        runCatching {
            require(hasEnoughSpace(2L * 1024L * 1024L)) { "Ruang penyimpanan perangkat hampir penuh." }
            val safeName = sanitizeFileName(displayName)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, "$relativeSubDir/ACA.AI")
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                val uri = context.contentResolver.insert(collection, values)
                    ?: error("Gagal membuat entri MediaStore.")
                try {
                    context.contentResolver.openOutputStream(uri)?.use { output ->
                        StreamCopyGuard.copyWithByteLimit(source, output, maxBytes)
                    } ?: error("Gagal membuka stream tujuan.")
                    values.clear()
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                    context.contentResolver.update(uri, values, null, null)
                    uri
                } catch (e: Exception) {
                    context.contentResolver.delete(uri, null, null)
                    throw e
                }
            } else {
                val baseDir = context.getExternalFilesDir(Environment.DIRECTORY_PICTURES) ?: File(context.filesDir, "Pictures")
                val dir = File(baseDir, "ACA.AI").apply { if (!exists() && !mkdirs()) error("Gagal menyiapkan folder gambar aplikasi.") }
                val out = File(dir, safeName)
                try {
                    FileOutputStream(out).use { output ->
                        StreamCopyGuard.copyWithByteLimit(source, output, maxBytes)
                    }
                    FileProvider.getUriForFile(context, "\${context.packageName}.fileprovider", out)
                } catch (e: Exception) {
                    out.delete()
                    throw e
                }
            }
        }
    }

    suspend fun shareFile(sourceFile: File, mimeType: String, title: String): Result<Unit> =
        withContext(Dispatchers.IO) {
            runCatching {
                val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
                pruneLruCache(exportDir, maxCacheBytes)
                val copied = File(exportDir, sanitizeFileName(sourceFile.name))
                sourceFile.inputStream().use { input ->
                    FileOutputStream(copied).use { output ->
                        StreamCopyGuard.copyWithByteLimit(input, output, 20L * 1024L * 1024L)
                    }
                }
                val contentUri = FileProvider.getUriForFile(context, "\${context.packageName}.fileprovider", copied)
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    type = mimeType
                    putExtra(Intent.EXTRA_STREAM, contentUri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                try {
                    context.startActivity(Intent.createChooser(sendIntent, title).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) })
                } catch (_: ActivityNotFoundException) {
                    error("Tidak ada aplikasi yang dapat menerima file ini.")
                }
            }
        }

    fun pruneLruCache(dir: File, maxBytes: Long): Long {
        if (!dir.exists()) return 0L
        val files = dir.listFiles()?.filter { it.isFile }?.sortedBy { it.lastModified() } ?: return 0L
        var total = files.sumOf { it.length() }
        for (file in files) {
            if (total <= maxBytes) break
            val size = file.length()
            if (file.delete()) total -= size
        }
        return total
    }

    fun copyToClipboardSafe(label: String, text: String, maxChunkChars: Int = 50_000): Result<Boolean> =
        runCatching {
            val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val truncated = text.length > maxChunkChars
            manager.setPrimaryClip(ClipData.newPlainText(label, if (truncated) text.take(maxChunkChars) else text))
            !truncated
        }

    private fun sanitizeFileName(name: String): String =
        name.replace(Regex("[^A-Za-z0-9._-]"), "_").replace(Regex("_+"), "_").trim('.', '_', '-').ifBlank { "aca_export.bin" }
}
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/ui/AcaViewModel.kt': `package com.ltfgroup.acaai.ui

import android.app.Application
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import android.os.SystemClock
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import com.ltfgroup.acaai.security.LogSanitizer
import com.ltfgroup.acaai.data.AcaStorageMigration
import com.ltfgroup.acaai.data.AtomicHistoryStore
import com.ltfgroup.acaai.model.ChatMessage
import com.ltfgroup.acaai.model.ChatAttachmentInfo
import com.ltfgroup.acaai.model.ChatThread
import com.ltfgroup.acaai.model.MessageType
import com.ltfgroup.acaai.model.PersistedAppState
import com.ltfgroup.acaai.model.ThemeMode
import com.ltfgroup.acaai.network.AcaAiEngine
import com.ltfgroup.acaai.network.AiAttachmentPayload
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import java.util.UUID
import java.io.ByteArrayOutputStream
import java.io.IOException

class AcaViewModel(
    application: Application,
    private val savedStateHandle: SavedStateHandle
) : AndroidViewModel(application) {
    private val historyStore = AtomicHistoryStore(application.filesDir)

    val inputText = savedStateHandle.getStateFlow("inputText", "")
    val activeRequestId = savedStateHandle.getStateFlow<String?>("activeRequestId", null)

    private val _themeMode = MutableStateFlow(ThemeMode.LIGHT)
    val themeMode: StateFlow<ThemeMode> = _themeMode.asStateFlow()

    private val _activeMode = MutableStateFlow("chat")
    val activeMode: StateFlow<String> = _activeMode.asStateFlow()

    fun setMode(mode: String) {
        if (mode in setOf("chat", "code", "summarize", "web")) _activeMode.value = mode
    }

    private val _threads = MutableStateFlow<List<ChatThread>>(emptyList())
    val threads: StateFlow<List<ChatThread>> = _threads.asStateFlow()

    private val _messages = MutableStateFlow<List<ChatMessage>>(emptyList())
    val messages: StateFlow<List<ChatMessage>> = _messages.asStateFlow()

    private val _isSending = MutableStateFlow(false)
    val isSending: StateFlow<Boolean> = _isSending.asStateFlow()

    private val _errorBanner = MutableStateFlow<String?>(null)
    val errorBanner: StateFlow<String?> = _errorBanner.asStateFlow()

    private var activeJob: Job? = null
    private var activeThreadId: String? = null
    private var lastThemeSwitchMs = 0L

    init {
        val raw = historyStore.readVerified().getOrNull()
        val migrated = AcaStorageMigration.migrate(raw)
        _themeMode.value = migrated.state.themeMode
        _threads.value = migrated.state.threads
        val activeThread = migrated.state.threads.firstOrNull { it.id == migrated.state.activeThreadId }
            ?: migrated.state.threads.maxByOrNull { it.updatedAt }
        activeThreadId = activeThread?.id
        _messages.value = activeThread?.messages.orEmpty().map { it.copy(isStreaming = false, progress = null) }
    }

    fun updateInput(v: String) { savedStateHandle["inputText"] = v }
    fun clearError() { _errorBanner.value = null }
    fun setErrorBanner(message: String) { _errorBanner.value = message }

    fun openThread(threadId: String) {
        val thread = _threads.value.firstOrNull { it.id == threadId } ?: return
        cancelActiveRequest()
        activeThreadId = thread.id
        _messages.value = thread.messages
        persistState()
    }

    fun toggleThemeDebounced() {
        val now = SystemClock.elapsedRealtime()
        if (now - lastThemeSwitchMs < 250L) return
        lastThemeSwitchMs = now
        _themeMode.value = if (_themeMode.value == ThemeMode.DARK) ThemeMode.LIGHT else ThemeMode.DARK
        persistState()
    }

    fun startNewChat() {
        cancelActiveRequest()
        _messages.value = emptyList()
        activeThreadId = null
        savedStateHandle["inputText"] = ""
        persistState()
    }

    fun sendMessage(prompt: String, attachmentUris: List<Uri> = emptyList()) {
        val trimmed = prompt.trim()
        if ((trimmed.isEmpty() && attachmentUris.isEmpty()) || _isSending.value) return
        val isImg = listOf("buat gambar", "generate gambar", "bikin gambar", "lukis ", "/image ")
            .any { trimmed.startsWith(it, ignoreCase = true) }
        if (isImg && attachmentUris.isNotEmpty()) {
            _errorBanner.value = "Pembuatan gambar dengan lampiran referensi belum tersedia. Kirim prompt gambar tanpa lampiran."
            return
        }
        if (attachmentUris.size > 4) {
            _errorBanner.value = "Maksimal 4 lampiran dalam satu pesan."
            return
        }
        val reqId = UUID.randomUUID().toString()
        savedStateHandle["activeRequestId"] = reqId
        savedStateHandle["inputText"] = ""
        _isSending.value = true
        _errorBanner.value = null

        val history = _messages.value
            .filter { !it.isStreaming && it.text.isNotBlank() }
            .takeLast(10)
            .map { (if (it.isUser) "user" else "assistant") to it.text }
        val userMsg = ChatMessage(
            isUser = true,
            text = trimmed.ifBlank { "Lampiran" },
            attachments = attachmentUris.map { uri ->
                ChatAttachmentInfo(name = uri.lastPathSegment?.substringAfterLast(':') ?: "Lampiran", mimeType = "application/octet-stream", sizeBytes = 0L)
            }
        )
        val botId = "a-$reqId"

        _messages.value = _messages.value + userMsg + ChatMessage(
            id = botId,
            isUser = false,
            type = if (isImg) MessageType.IMAGE_GEN else MessageType.TEXT,
            text = if (isImg) "Sedang membuat gambar..." else "",
            isStreaming = true,
            progress = if (isImg) 0.1f else null
        )

        activeJob = viewModelScope.launch {
            try {
                withTimeout(180_000L) {
                    val attachmentPayloads = if (attachmentUris.isNotEmpty()) readAttachmentPayloads(attachmentUris) else emptyList()
                    if (attachmentPayloads.isNotEmpty()) {
                        val infos = attachmentPayloads.map { ChatAttachmentInfo(it.name, it.mimeType, it.sizeBytes) }
                        _messages.value = _messages.value.map { if (it.id == userMsg.id) it.copy(attachments = infos) else it }
                    }
                    if (isImg) {
                        val res = AcaAiEngine.generateImage(getApplication(), trimmed) { p ->
                            _messages.value = _messages.value.map { if (it.id == botId) it.copy(progress = p) else it }
                        }
                        res.onSuccess { uri ->
                            _messages.value = _messages.value.map {
                                if (it.id == botId) it.copy(text = "Gambar selesai dibuat:", imageUrls = listOf(uri), progress = null, isStreaming = false)
                                else it
                            }
                        }.onFailure { err ->
                            _errorBanner.value = LogSanitizer.sanitize(err.message)
                            _messages.value = _messages.value.map {
                                if (it.id == botId) it.copy(text = "Gagal membuat gambar.", progress = null, isStreaming = false)
                                else it
                            }
                        }
                    } else {
                        AcaAiEngine.streamChat(trimmed, history, _activeMode.value, attachmentPayloads).collect { partial ->
                            _messages.value = _messages.value.map {
                                if (it.id == botId) it.copy(text = partial, isStreaming = true) else it
                            }
                        }
                        _messages.value = _messages.value.map {
                            if (it.id == botId) it.copy(isStreaming = false) else it
                        }
                    }
                }
            } catch (_: CancellationException) {
                _messages.value = _messages.value.map {
                    if (it.id == botId) it.copy(text = it.text.ifBlank { "Permintaan dibatalkan." }, isStreaming = false, progress = null) else it
                }
            } catch (_: OutOfMemoryError) {
                _errorBanner.value = "Memori perangkat tidak mencukupi."
                _messages.value = _messages.value.map { if (it.id == botId) it.copy(text = "Permintaan terlalu besar untuk diproses di perangkat ini.", isStreaming = false, progress = null) else it }
            } catch (e: Exception) {
                _errorBanner.value = LogSanitizer.sanitize(e.message)
                _messages.value = _messages.value.map { if (it.id == botId) it.copy(text = "Gagal memproses pesan atau lampiran.", isStreaming = false, progress = null) else it }
            } finally {
                val stillOwnsRequest = savedStateHandle.get<String>("activeRequestId") == reqId
                if (stillOwnsRequest) {
                    _isSending.value = false
                    savedStateHandle["activeRequestId"] = null
                    activeJob = null
                    persistState()
                } else if (savedStateHandle.get<String>("activeRequestId") == null) {
                    persistState()
                }
            }
        }
    }

    private suspend fun readAttachmentPayloads(uris: List<Uri>): List<AiAttachmentPayload> = withContext(Dispatchers.IO) {
        val resolver = getApplication<Application>().contentResolver
        var totalBytes = 0L
        uris.map { uri ->
            val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) cursor.getString(0) else null
            }?.take(120) ?: uri.lastPathSegment?.substringAfterLast(':')?.take(120) ?: "lampiran"
            val mime = (resolver.getType(uri) ?: "").lowercase().substringBefore(';').trim()
            val allowed = mime.startsWith("image/") || mime.startsWith("audio/") || mime.startsWith("video/") || mime.startsWith("text/") ||
                mime in setOf("application/pdf", "application/json", "application/xml")
            if (!allowed) throw IOException("Format lampiran $name tidak didukung.")
            val output = ByteArrayOutputStream()
            val input = resolver.openInputStream(uri) ?: throw IOException("Lampiran $name tidak dapat dibuka.")
            input.use { stream ->
                val buffer = ByteArray(8192)
                var fileBytes = 0L
                while (true) {
                    val count = stream.read(buffer)
                    if (count < 0) break
                    fileBytes += count
                    if (fileBytes > 12L * 1024L * 1024L) throw IOException("Lampiran $name melebihi batas 12 MB.")
                    output.write(buffer, 0, count)
                }
                totalBytes += fileBytes
                if (totalBytes > 20L * 1024L * 1024L) throw IOException("Total lampiran melebihi batas 20 MB.")
            }
            val bytes = output.toByteArray()
            AiAttachmentPayload(name, mime, Base64.encodeToString(bytes, Base64.NO_WRAP), bytes.size.toLong())
        }
    }

    fun cancelActiveRequest() {
        activeJob?.cancel()
        activeJob = null
        _isSending.value = false
        savedStateHandle["activeRequestId"] = null
    }

    private fun persistState() {
        val currentMsgs = _messages.value
        val updatedThreads = if (currentMsgs.isNotEmpty()) {
            val now = System.currentTimeMillis()
            val id = activeThreadId ?: UUID.randomUUID().toString().also { activeThreadId = it }
            val previous = _threads.value.firstOrNull { it.id == id }
            val title = previous?.title?.takeIf { it.isNotBlank() }
                ?: currentMsgs.firstOrNull { it.isUser }?.text?.take(42)?.ifBlank { "Obrolan Baru" }
                ?: "Obrolan Baru"
            val current = ChatThread(
                id = id,
                title = title,
                messages = currentMsgs.map { it.copy(isStreaming = false, progress = null) },
                pinned = previous?.pinned ?: false,
                createdAt = previous?.createdAt ?: now,
                updatedAt = now
            )
            (listOf(current) + _threads.value.filterNot { it.id == id })
                .sortedByDescending { it.updatedAt }
                .take(40)
        } else {
            _threads.value
        }
        _threads.value = updatedThreads
        AcaStorageMigration.saveStateAtomic(
            getApplication<Application>().filesDir,
            PersistedAppState(
                schemaVersion = AcaStorageMigration.CURRENT_SCHEMA,
                themeMode = _themeMode.value,
                activeThreadId = activeThreadId,
                threads = updatedThreads
            )
        )
    }

    override fun onCleared() {
        cancelActiveRequest()
        super.onCleared()
    }
}
`,

  'android-app/app/src/main/java/com/ltfgroup/acaai/ui/AcaScreen.kt': `package com.ltfgroup.acaai.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import coil.compose.AsyncImage
import android.net.Uri
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.ltfgroup.acaai.model.ThemeMode

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AcaApp(vm: AcaViewModel) {
    val lifecycleOwner = LocalLifecycleOwner.current
    val inputText by vm.inputText.collectAsStateWithLifecycle()
    val messages by vm.messages.collectAsStateWithLifecycle()
    val threads by vm.threads.collectAsStateWithLifecycle()
    val isSending by vm.isSending.collectAsStateWithLifecycle()
    val errorBanner by vm.errorBanner.collectAsStateWithLifecycle()
    val themeMode by vm.themeMode.collectAsStateWithLifecycle()
    val activeMode by vm.activeMode.collectAsStateWithLifecycle()

    var menuExpanded by remember { mutableStateOf(false) }
    var showRecentChatsSheet by remember { mutableStateOf(false) }
    var selectedAttachments by remember { mutableStateOf<List<Uri>>(emptyList()) }
    val attachmentPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        selectedAttachments = uris.take(4)
        if (uris.size > 4) vm.setErrorBanner("Maksimal 4 lampiran dalam satu pesan.")
    }

    // Clean lifecycle observer: cancel active request when the activity is destroyed
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_DESTROY -> vm.cancelActiveRequest()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f, fill = false)) {
                    Text(
                        "ACA.AI",
                        color = MaterialTheme.colorScheme.onBackground,
                        fontWeight = FontWeight.ExtraBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "BY LTF GROUP",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            style = MaterialTheme.typography.labelSmall,
                            maxLines = 1
                        )
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { vm.startNewChat() }) {
                        Icon(Icons.Default.Add, contentDescription = "Obrolan baru")
                    }
                    Box {
                        IconButton(onClick = { menuExpanded = true }, modifier = Modifier.testTag("overflow_menu_btn")) {
                            Icon(Icons.Default.MoreVert, contentDescription = "Menu lainnya")
                        }
                        DropdownMenu(expanded = menuExpanded, onDismissRequest = { menuExpanded = false }) {
                            DropdownMenuItem(
                                text = { Text("Recent Chats") },
                                leadingIcon = { Icon(Icons.Default.History, contentDescription = null, tint = MaterialTheme.colorScheme.primary) },
                                onClick = {
                                    menuExpanded = false
                                    showRecentChatsSheet = true
                                }
                            )
                            DropdownMenuItem(
                                text = { Text(if (themeMode == ThemeMode.DARK) "Tema Terang" else "Tema Gelap (Matte)") },
                                leadingIcon = {
                                    Icon(
                                        if (themeMode == ThemeMode.DARK) Icons.Default.LightMode else Icons.Default.DarkMode,
                                        contentDescription = null
                                    )
                                },
                                onClick = {
                                    menuExpanded = false
                                    vm.toggleThemeDebounced()
                                }
                            )
                        }
                    }
                }
            }
        },
        bottomBar = { }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .imePadding()
                .background(MaterialTheme.colorScheme.background)
        ) {
            if (errorBanner != null) {
                Surface(
                    color = Color(0xFFFFF1F2),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(errorBanner.orEmpty(), color = Color(0xFF9F1239), modifier = Modifier.weight(1f))
                        TextButton(onClick = { vm.clearError() }) { Text("Tutup") }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf("chat" to "Chat", "code" to "Kode", "summarize" to "Ringkas", "web" to "Cari Web").forEach { (modeId, label) ->
                    FilterChip(
                        selected = activeMode == modeId,
                        onClick = { vm.setMode(modeId) },
                        label = { Text(label) }
                    )
                }
            }

            if (messages.isEmpty()) {
                    Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                        Text(
                            "Hallo",
                            color = MaterialTheme.colorScheme.onBackground,
                            style = MaterialTheme.typography.displaySmall,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.testTag("initial_greeting_hallo")
                        )
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(messages, key = { it.id }) { msg ->
                            Box(
                                modifier = Modifier.fillMaxWidth(),
                                contentAlignment = if (msg.isUser) Alignment.CenterEnd else Alignment.CenterStart
                            ) {
                                Surface(
                                    color = if (msg.isUser) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                                    shape = RoundedCornerShape(16.dp)
                                ) {
                                    Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                                        Text(
                                            msg.text,
                                            color = if (msg.isUser) Color.White else MaterialTheme.colorScheme.onSurface
                                        )
                                        msg.attachments.forEach { attachment ->
                                            Text("📎 \${attachment.name}", color = if (msg.isUser) Color.White else MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
                                        }
                                        msg.imageUrls.firstOrNull()?.let { imageUri ->
                                            Spacer(Modifier.height(8.dp))
                                            AsyncImage(
                                                model = Uri.parse(imageUri),
                                                contentDescription = "Gambar hasil AI",
                                                modifier = Modifier.fillMaxWidth().heightIn(max = 360.dp)
                                            )
                                        }
                                        if (msg.progress != null && msg.progress < 1f) {
                                            Spacer(Modifier.height(6.dp))
                                            LinearProgressIndicator(progress = { msg.progress })
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if (selectedAttachments.isNotEmpty()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("\${selectedAttachments.size} lampiran dipilih", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        TextButton(onClick = { selectedAttachments = emptyList() }) { Text("Hapus") }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = { attachmentPicker.launch(arrayOf("*/*")) }, enabled = !isSending) {
                        Icon(Icons.Default.AttachFile, contentDescription = "Lampirkan file", tint = MaterialTheme.colorScheme.primary)
                    }
                    OutlinedTextField(
                        value = inputText,
                        onValueChange = { vm.updateInput(it) },
                        modifier = Modifier.weight(1f),
                        placeholder = { Text("Tanya / buat gambar...") },
                        singleLine = true,
                        shape = RoundedCornerShape(24.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    if (isSending) {
                        IconButton(onClick = { vm.cancelActiveRequest() }) {
                            Icon(Icons.Default.Stop, contentDescription = "Stop", tint = Color(0xFFDC2626))
                        }
                    } else {
                        IconButton(
                            onClick = {
                                vm.sendMessage(inputText, selectedAttachments)
                                selectedAttachments = emptyList()
                            },
                            enabled = !isSending && (inputText.isNotBlank() || selectedAttachments.isNotEmpty())
                        ) {
                            Icon(Icons.Default.Send, contentDescription = "Kirim", tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
        }
    }

    if (showRecentChatsSheet) {
        ModalBottomSheet(onDismissRequest = { showRecentChatsSheet = false }) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Recent Chats", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                if (threads.isEmpty()) {
                    Text("Belum ada percakapan tersimpan.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 420.dp)) {
                        items(threads, key = { it.id }) { thread ->
                            TextButton(
                                onClick = {
                                    vm.openThread(thread.id)
                                    showRecentChatsSheet = false
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(thread.title, modifier = Modifier.fillMaxWidth(), maxLines = 2)
                            }
                        }
                    }
                }
                Spacer(Modifier.height(12.dp))
            }
        }
    }

}
`,

  'android-app/app/src/test/java/com/ltfgroup/acaai/SchemaMigrationTest.kt': `package com.ltfgroup.acaai

import com.ltfgroup.acaai.data.AcaStorageMigration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SchemaMigrationTest {
    @Test
    fun migratesLegacyFlatMessagesIntoV3Thread() {
        val legacy = "{\\"schemaVersion\\":1,\\"messages\\":[{\\"role\\":\\"user\\",\\"text\\":\\"Halo Cubase\\"}]}"
        val res = AcaStorageMigration.migrate(legacy, 1_000L)
        assertTrue(res.migrated)
        assertFalse(res.isolatedReset)
        assertEquals(3, res.state.schemaVersion)
        assertEquals(1, res.state.threads.size)
        assertEquals("Halo Cubase", res.state.threads.first().title)
    }

    @Test
    fun isolatesCorruptPayloadWithoutCrashing() {
        val res = AcaStorageMigration.migrate("{not-json!!!")
        assertTrue(res.isolatedReset)
        assertEquals(3, res.state.schemaVersion)
        assertTrue(res.state.threads.isEmpty())
    }
}
`,

  'android-app/app/src/test/java/com/ltfgroup/acaai/StreamLimitTest.kt': `package com.ltfgroup.acaai

import com.ltfgroup.acaai.data.StreamCopyGuard
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream

class StreamLimitTest {
    @Test
    fun enforcesActualByteCap() {
        val ok = ByteArrayOutputStream()
        assertEquals(6L, StreamCopyGuard.copyWithByteLimit(ByteArrayInputStream("ACA.AI".toByteArray()), ok, 32L))
    }

    @Test(expected = IllegalArgumentException::class)
    fun throwsWhenExceeded() {
        StreamCopyGuard.copyWithByteLimit(ByteArrayInputStream(ByteArray(512)), ByteArrayOutputStream(), 128L)
    }
}
`,

  'android-app/app/src/test/java/com/ltfgroup/acaai/AtomicHistoryStoreTest.kt': `package com.ltfgroup.acaai

import com.ltfgroup.acaai.data.AtomicHistoryStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class AtomicHistoryStoreTest {
    @Test
    fun writesAndReadsSingleFileEnvelope() {
        val dir = Files.createTempDirectory("aca-history-test").toFile()
        try {
            val store = AtomicHistoryStore(dir)
            assertTrue(store.writeAtomic("[]").isSuccess)
            assertEquals("[]", store.readVerified().getOrThrow())
            assertTrue(File(dir, "aca_chat_history.json").exists())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun detectsTamperedPayload() {
        val dir = Files.createTempDirectory("aca-history-test").toFile()
        try {
            val store = AtomicHistoryStore(dir)
            assertTrue(store.writeAtomic("[]").isSuccess)
            val file = File(dir, "aca_chat_history.json")
            file.writeText(file.readText().replace("[]", "[tampered]"))
            assertTrue(store.readVerified().isFailure)
        } finally {
            dir.deleteRecursively()
        }
    }
}
`,

  'android-app/app/src/androidTest/java/com/ltfgroup/acaai/AcaFlowsTest.kt': `package com.ltfgroup.acaai

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Rule
import org.junit.Test

class AcaFlowsTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    @Test
    fun halloInitialScreenAndRecentChatsMenuWork() {
        rule.onNodeWithTag("initial_greeting_hallo").assertIsDisplayed()
        rule.onNodeWithTag("overflow_menu_btn").performClick()
        rule.onNodeWithText("Recent Chats").performClick()
        rule.onNodeWithText("Belum ada percakapan tersimpan.").assertIsDisplayed()
    }

    @Test
    fun webSearchModeIsVisible() {
        rule.onNodeWithText("Cari Web").assertIsDisplayed()
    }

    @Test
    fun attachmentPickerIsAvailable() {
        rule.onNodeWithContentDescription("Lampirkan file").assertIsDisplayed()
    }
}
`,

  'scripts/build-release.sh': `#!/usr/bin/env bash
set -euo pipefail

if [[ -z "\${ACA_API_BASE_URL:-}" || ! "\${ACA_API_BASE_URL}" =~ ^https://[^/]+ || "\${ACA_API_BASE_URL}" == *example.com* || "\${ACA_API_BASE_URL}" == *.example* || "\${ACA_API_BASE_URL}" == *your-aca* || "\${ACA_API_BASE_URL}" == *domain-backend* ]]; then
  echo "ACA_API_BASE_URL wajib berisi domain backend cloud HTTPS yang nyata, bukan placeholder." >&2
  exit 1
fi
cd "$(dirname "$0")/../android-app"
gradle clean testDebugUnitTest assembleRelease

OUT_DIR="../dist-android"
mkdir -p "$OUT_DIR"
UNIVERSAL_APK=$(find app/build/outputs/apk/release -maxdepth 1 -type f -name "*universal*.apk" -print -quit)
if [[ -z "$UNIVERSAL_APK" ]]; then echo "APK universal tidak ditemukan." >&2; exit 1; fi
cp "$UNIVERSAL_APK" "$OUT_DIR/ACA.AI-v2.3.0-universal.apk"

SDK_ROOT="\${ANDROID_SDK_ROOT:-\${ANDROID_HOME:-}}"
APKSIGNER="\${SDK_ROOT}/build-tools/36.0.0/apksigner"
AAPT="\${SDK_ROOT}/build-tools/36.0.0/aapt"
[[ -x "$APKSIGNER" ]] || APKSIGNER="$(command -v apksigner || true)"
[[ -x "$AAPT" ]] || AAPT="$(command -v aapt || true)"
if [[ -z "$APKSIGNER" || ! -x "$APKSIGNER" || -z "$AAPT" || ! -x "$AAPT" ]]; then
  echo "Android Build Tools apksigner dan aapt wajib tersedia untuk verifikasi rilis." >&2
  exit 1
fi
"$APKSIGNER" verify --verbose --print-certs "$OUT_DIR/ACA.AI-v2.3.0-universal.apk"
"$AAPT" dump badging "$OUT_DIR/ACA.AI-v2.3.0-universal.apk" | grep -q "package: name='com.ltfgroup.acaai'" || {
  echo "Package ID APK tidak sesuai." >&2
  exit 1
}

cd "$OUT_DIR"
sha256sum *.apk > SHA256SUMS.txt
echo "Rilis Android v2.3.0 selesai. Cek $OUT_DIR/SHA256SUMS.txt"
`,

  '.github/workflows/build-apk.yml': `name: Build ACA.AI Universal Signed APK v2.3.0

on:
  workflow_dispatch:
  push:
    tags:
      - 'v*'

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - uses: android-actions/setup-android@v3
      - name: Install Android SDK 36
        run: sdkmanager "platforms;android-36" "build-tools;36.0.0" "system-images;android-36;google_apis;x86_64" "emulator"
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.11.1'
      - name: Run Unit Tests
        env:
          ACA_API_BASE_URL: \${{ secrets.ACA_API_BASE_URL }}
        run: |
          cd android-app
          gradle testDebugUnitTest
      - name: Run Android Instrumentation Tests
        uses: reactivecircus/android-emulator-runner@v2
        with:
          api-level: 36
          target: google_apis
          arch: x86_64
          profile: pixel_2
          script: |
            cd android-app
            ACA_API_BASE_URL="\${{ secrets.ACA_API_BASE_URL }}" gradle connectedDebugAndroidTest
      - name: Decode Release Keystore
        env:
          ACA_KEYSTORE_BASE64: \${{ secrets.ACA_KEYSTORE_BASE64 }}
        run: |
          test -n "$ACA_KEYSTORE_BASE64" || { echo "ACA_KEYSTORE_BASE64 belum diatur." >&2; exit 1; }
          printf '%s' "$ACA_KEYSTORE_BASE64" | base64 -d > android-app/release.keystore
          test -s android-app/release.keystore
      - name: Build Universal Signed APK
        env:
          ACA_KEYSTORE_PATH: release.keystore
          ACA_KEYSTORE_PASSWORD: \${{ secrets.ACA_KEYSTORE_PASSWORD }}
          ACA_KEY_ALIAS: \${{ secrets.ACA_KEY_ALIAS }}
          ACA_KEY_PASSWORD: \${{ secrets.ACA_KEY_PASSWORD }}
          ACA_API_BASE_URL: \${{ secrets.ACA_API_BASE_URL }}
        run: |
          cd android-app
          gradle assembleRelease
      - name: Verify APK Signatures & Checksums
        run: |
          APK=$(find android-app/app/build/outputs/apk/release -maxdepth 1 -type f -name '*universal*.apk' -print -quit)
          test -n "$APK"
          "$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --verbose --print-certs "$APK"
          "$ANDROID_HOME/build-tools/36.0.0/aapt" dump badging "$APK" | grep -q "package: name='com.ltfgroup.acaai'"
          sha256sum "$APK" > SHA256SUMS.txt
      - uses: actions/upload-artifact@v4
        with:
          name: ACA-AI-Android-v2.3.0-Universal-Release
          path: |
            android-app/app/build/outputs/apk/release/*universal*.apk
            SHA256SUMS.txt
`,

  'docs/ANDROID_INSTALL_GUIDE.md': `# Panduan Instalasi & Verifikasi APK ACA.AI v2.3.0 (Android 7.0–16+)

## 1. Berkas Rilis
- \`ACA.AI-v2.3.0-universal.apk\` — satu APK universal untuk perangkat ARM 32-bit/64-bit dan x86/x86_64 yang didukung.

## 2. Verifikasi Signature & Checksum
\`\`\`bash
sha256sum ACA.AI-v2.3.0-universal.apk
apksigner verify --verbose --print-certs ACA.AI-v2.3.0-universal.apk
\`\`\`
Cocokkan SHA-256 sertifikat dan package name \`com.ltfgroup.acaai\` sebelum upgrade-install atau rollback.
`,
};

let cachedBuffer: Buffer | null = null;
let cachedInfo: AndroidReleaseInfo | null = null;

export async function buildAndroidBundle(): Promise<{ buffer: Buffer; info: AndroidReleaseInfo }> {
  if (cachedBuffer && cachedInfo) {
    return { buffer: cachedBuffer, info: cachedInfo };
  }

  const zip = new JSZip();
  const checksumLines: string[] = [];

  for (const [filePath, content] of Object.entries(PROJECT_FILES)) {
    const fileHash = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
    checksumLines.push(`${fileHash}  ${filePath}`);
    zip.file(filePath, content);
  }

  zip.file('SHA256SUMS.txt', checksumLines.join('\n') + '\n');

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  const bundleSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  const info: AndroidReleaseInfo = {
    appName: 'ACA.AI',
    packageId: 'com.ltfgroup.acaai',
    versionName: '2.3.0',
    versionCode: 230,
    minSdk: 24,
    targetSdk: 36,
    compileSdk: 36,
    supportedAndroidRange: 'Android 7.0 (API 24) – Android 16+ (API 36)',
    abis: ['arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64', 'universal'],
    bundleFileName: 'ACA.AI-Android-Kotlin-Compose-v2.3.0.zip',
    bundleSizeBytes: buffer.byteLength,
    bundleSha256,
    includedFilesCount: Object.keys(PROJECT_FILES).length + 1,
    apkPipeline: {
      universalTarget: 'ACA.AI-v2.3.0-universal.apk (signed v1+v2+v3, R8)',
      arm64Target: 'Termasuk dalam APK universal',
      aabTarget: 'Tidak dibuat pada jalur APK universal ini',
      offlineFullPackNote:
        'v2.3.0 mencakup schemaVersion 3 + migrasi aman, Light/Matte Black Dark Mode, AcaModels/AcaAiEngine (streaming SSE & image generation), pemulihan thread aktif, penyimpanan gambar MIME-aware, dan unit/instrumentation tests.',
      signingMethod: 'Keystore release via env ACA_KEYSTORE_* / keystore.properties (tanpa hardcoded secret)',
    },
    compatibilityMatrix: [
      {
        version: 'Android 13–16+',
        api: 'API 33–36',
        storageBehavior: 'MediaStore IS_PENDING + FileProvider untuk file aplikasi',
        permissions: 'INTERNET + system picker (no broad media permission)',
        status: 'Target konfigurasi; uji perangkat belum dilakukan',
      },
      {
        version: 'Android 10–12L',
        api: 'API 29–32',
        storageBehavior: 'Scoped Storage + MediaStore IS_PENDING',
        permissions: 'INTERNET + system picker (no broad storage permission)',
        status: 'Target konfigurasi; uji perangkat belum dilakukan',
      },
      {
        version: 'Android 7.0–9.0',
        api: 'API 24–28',
        storageBehavior: 'App-specific Pictures/ACA.AI + FileProvider',
        permissions: 'INTERNET + system picker (no broad storage permission)',
        status: 'Target konfigurasi; uji perangkat belum dilakukan',
      },
    ],
    generatedAt: new Date().toISOString(),
  };

  cachedBuffer = buffer;
  cachedInfo = info;
  return { buffer, info };
}
