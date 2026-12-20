package com.ltfgroup.acaai.network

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
import kotlinx.serialization.json.jsonArray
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
            // "prompt" supports the deployed Worker contract; "message" keeps
            // compatibility with the bundled Node backend.
            put("prompt", prompt)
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
            .url("${baseUrl.trimEnd('/')}/chat/stream")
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
                    throw IOException(serverMessage ?: "Layanan AI mengembalikan HTTP ${res.code}.")
                }
                val contentType = res.header("Content-Type").orEmpty()
                if (contentType.contains("application/json", ignoreCase = true)) {
                    val rawResponse = res.body?.string().orEmpty()
                    val responseText = runCatching {
                        val response = json.parseToJsonElement(rawResponse).jsonObject
                        response["text"]?.jsonPrimitive?.contentOrNull
                            ?: response["response"]?.jsonPrimitive?.contentOrNull
                            ?: response["output"]?.jsonPrimitive?.contentOrNull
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
                        val type = obj["type"]?.jsonPrimitive?.contentOrNull
                        val delta = when {
                            obj["delta"] != null ->
                                obj["delta"]?.jsonPrimitive?.contentOrNull
                            type == "delta" || type == "text" || type == "chunk" ->
                                obj["text"]?.jsonPrimitive?.contentOrNull
                                    ?: obj["content"]?.jsonPrimitive?.contentOrNull
                            obj["choices"] != null -> runCatching {
                                obj["choices"]!!.jsonArray.first().jsonObject["delta"]!!
                                    .jsonObject["content"]!!.jsonPrimitive.content
                            }.getOrNull()
                            else -> null
                        }.orEmpty()
                        if (delta.isNotEmpty()) {
                            accumulated.append(delta)
                            emit(accumulated.toString())
                        }
                        if (type == "error" || obj["error"] != null) {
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
            val bodyJson = "{\"prompt\":${jsonQuote(prompt)}}"
            val req = Request.Builder()
                .url("${baseUrl.trimEnd('/')}/image/generate")
                .post(bodyJson.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            val call = client.newCall(req)
            val cancelHandle = currentCoroutineContext()[Job]?.invokeOnCompletion { cause ->
                if (cause is CancellationException) call.cancel()
            }
            try {
            call.execute().use { res ->
                val responseBody = res.body
                if (!res.isSuccessful) {
                    val rawError = responseBody?.string().orEmpty()
                    val serverMessage = runCatching {
                        json.parseToJsonElement(rawError).jsonObject["error"]?.jsonPrimitive?.contentOrNull
                    }.getOrNull()
                    return@withContext Result.failure(IOException(serverMessage ?: "Gagal membuat gambar (HTTP ${res.code})."))
                }
                onProgress(0.75f)
                val responseType = res.header("Content-Type").orEmpty().substringBefore(';').trim().lowercase()
                val (bytes, mimeType) = if (responseType.startsWith("image/")) {
                    (responseBody?.bytes() ?: ByteArray(0)) to responseType
                } else {
                    val raw = responseBody?.string().orEmpty()
                    val obj = runCatching { json.parseToJsonElement(raw).jsonObject }.getOrElse {
                        return@withContext Result.failure(IOException("Format respons gambar dari server tidak valid."))
                    }
                    val imageValue = obj["imageUrl"]?.jsonPrimitive?.contentOrNull
                        ?: obj["image"]?.jsonPrimitive?.contentOrNull
                        ?: obj["data"]?.jsonPrimitive?.contentOrNull
                        ?: return@withContext Result.failure(IOException("Server tidak mengirim data gambar."))
                    val dataUrl = imageValue.substringAfter("base64,", imageValue)
                    val detectedMime = obj["mimeType"]?.jsonPrimitive?.contentOrNull
                        ?: imageValue.substringAfter("data:", "image/png").substringBefore(';').ifBlank { "image/png" }
                    val decoded = runCatching { Base64.decode(dataUrl, Base64.DEFAULT) }.getOrElse {
                        return@withContext Result.failure(IOException("Data gambar dari server tidak valid."))
                    }
                    decoded to detectedMime
                }
                if (bytes.isEmpty()) return@withContext Result.failure(IOException("Gambar yang diterima kosong."))
                val extension = when (mimeType.lowercase()) {
                    "image/jpeg" -> "jpg"
                    "image/webp" -> "webp"
                    "image/png" -> "png"
                    else -> "img"
                }
                val io = AcaIoRepository(context)
                val uri = io.downloadToPublic(
                    source = ByteArrayInputStream(bytes),
                    displayName = "ACA_IMG_${System.currentTimeMillis()}.$extension",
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
            .replace("\\", "\\\\")
            .replace("\"", "\\\"")
            .replace("\n", "\\n")
            .replace("\r", "\\r")
        return "\"$escaped\""
    }
}
