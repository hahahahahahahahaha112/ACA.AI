package com.ltfgroup.acaai.ui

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
                                            Text("📎 ${attachment.name}", color = if (msg.isUser) Color.White else MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelSmall)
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
                        Text("${selectedAttachments.size} lampiran dipilih", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
