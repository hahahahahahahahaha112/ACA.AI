package com.ltfgroup.acaai.data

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
