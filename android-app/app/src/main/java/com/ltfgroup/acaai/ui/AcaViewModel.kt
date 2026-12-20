package com.ltfgroup.acaai.ui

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
