package com.ltfgroup.acaai.model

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
