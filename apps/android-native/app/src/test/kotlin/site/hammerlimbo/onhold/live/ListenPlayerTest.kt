package site.hammerlimbo.onhold.live

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlinx.coroutines.test.runCurrent
import site.hammerlimbo.onhold.core.Mulaw

class MulawTest {
    /** The protocol's listen.ts formula, written out again as the reference. */
    private fun reference(byte: Int): Int {
        val u = byte.inv() and 0xff
        val magnitude = ((((u and 0x0f) shl 3) + 0x84) shl ((u shr 4) and 0x07)) - 0x84
        return if (u and 0x80 != 0) -magnitude else magnitude
    }

    @Test
    fun `decodes every byte as G711 does`() {
        assertEquals(0, Mulaw.toPcm16(0xff).toInt())
        assertEquals(0, Mulaw.toPcm16(0x7f).toInt())
        assertEquals(-32124, Mulaw.toPcm16(0x00).toInt())
        assertEquals(32124, Mulaw.toPcm16(0x80).toInt())
        for (byte in 0..255) assertEquals("byte $byte", reference(byte), Mulaw.toPcm16(byte).toInt())
        val bytes = ByteArray(256) { it.toByte() }
        assertEquals((0..255).map { reference(it) }, Mulaw.decode(bytes).map { it.toInt() })
    }
}

class ListenPlayerTest {
    private class ListSink : PcmSink {
        val written = mutableListOf<Short>()
        var playing = false
        var released = false

        override fun play() {
            playing = true
        }

        override fun write(samples: ShortArray): Int {
            written += samples.toList()
            return samples.size
        }

        override fun release() {
            released = true
        }
    }

    /** 100 ms of one μ-law byte, as one socket message carries. */
    private fun message(byte: Int) = ByteArray(800) { byte.toByte() }

    @Test
    fun `waits for half a second, then plays everything in order as one stream`() {
        val sinks = mutableListOf<ListSink>()
        val player = ListenPlayer { ListSink().also { sinks += it } }
        repeat(4) { player.add(message(0x80 + it)) }
        assertFalse(player.playing)
        assertTrue(sinks.isEmpty())
        player.add(message(0x84))
        assertTrue(player.playing)
        assertEquals(1, sinks.size)
        assertTrue(sinks[0].playing)
        assertEquals(4_000, sinks[0].written.size)
        assertEquals(Mulaw.toPcm16(0x80), sinks[0].written.first())
        assertEquals(Mulaw.toPcm16(0x84), sinks[0].written.last())
        player.add(message(0x90))
        assertEquals(4_800, sinks[0].written.size)
        assertEquals(1, sinks.size)
    }

    @Test
    fun `stopping releases the track and the next start buffers again`() {
        val sinks = mutableListOf<ListSink>()
        val player = ListenPlayer { ListSink().also { sinks += it } }
        repeat(5) { player.add(message(0x80)) }
        player.stop()
        assertTrue(sinks[0].released)
        assertFalse(player.playing)
        player.add(message(0x80))
        assertFalse(player.playing)
        assertEquals(1, sinks.size)
    }

    @Test
    fun `a side stays lit a moment after it stops, so the pills don't flicker`() {
        val lights = SpeakerLights(holdMs = 400)
        lights.heard(assistant = true, company = false, now = 1_000)
        assertTrue(lights.assistant(1_300))
        assertFalse(lights.company(1_300))
        assertFalse(lights.assistant(1_400))
        lights.heard(assistant = null, company = true, now = 1_500)
        assertTrue(lights.company(1_600))
        lights.clear()
        assertFalse(lights.company(1_600))
    }
}

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class PlayListenInTest {
    @Test
    fun `plays only while Listen in is on and releases the track when it goes off`() = kotlinx.coroutines.test.runTest {
        val listening = kotlinx.coroutines.flow.MutableStateFlow(false)
        val audio = kotlinx.coroutines.flow.MutableSharedFlow<site.hammerlimbo.onhold.core.ListenChunk>(extraBufferCapacity = 16)
        var made = 0
        var released = 0
        val player = ListenPlayer {
            made += 1
            object : PcmSink {
                override fun play() = Unit
                override fun write(samples: ShortArray) = samples.size
                override fun release() {
                    released += 1
                }
            }
        }
        val job = playListenIn(listening, audio, player)
        fun chunk() = site.hammerlimbo.onhold.core.ListenChunk("call-1", 0, ByteArray(800) { 0x80.toByte() }, null, null)
        runCurrent()
        audio.tryEmit(chunk())
        runCurrent()
        assertFalse(player.playing)
        listening.value = true
        runCurrent()
        repeat(5) { audio.tryEmit(chunk()); runCurrent() }
        assertTrue(player.playing)
        listening.value = false
        runCurrent()
        assertFalse(player.playing)
        assertEquals(1, made)
        assertEquals(1, released)
        job.cancel()
    }
}
