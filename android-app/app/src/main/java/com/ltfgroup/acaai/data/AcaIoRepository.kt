package com.ltfgroup.acaai.data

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
                    FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", out)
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
                val contentUri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", copied)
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
