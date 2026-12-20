package com.ltfgroup.acaai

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
