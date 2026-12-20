package com.ltfgroup.acaai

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
