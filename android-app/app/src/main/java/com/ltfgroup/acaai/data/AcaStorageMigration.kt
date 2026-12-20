package com.ltfgroup.acaai.data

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
