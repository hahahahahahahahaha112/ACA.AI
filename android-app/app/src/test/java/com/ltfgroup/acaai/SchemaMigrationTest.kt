package com.ltfgroup.acaai

import com.ltfgroup.acaai.data.AcaStorageMigration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SchemaMigrationTest {
    @Test
    fun migratesLegacyFlatMessagesIntoV3Thread() {
        val legacy = "{\"schemaVersion\":1,\"messages\":[{\"role\":\"user\",\"text\":\"Halo Cubase\"}]}"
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
