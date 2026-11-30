package site.hammerlimbo.onhold.ui.live

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class ChimeAndWaveTest {
    @Test
    fun theChimeIsFourShortQuietNotes() {
        val pcm = ChimeSynth.samples()
        // Four notes 180 ms apart, the last 170 ms long: 0.71 s.
        assertEquals(0.71 * ChimeSynth.SAMPLE_RATE, pcm.size.toDouble(), 1.0)
        val peak = pcm.maxOf { abs(it.toInt()) }
        assertTrue("audible", peak > 1_000)
        assertTrue("no louder than the web's 0.18 gain", peak <= (0.19 * Short.MAX_VALUE).toInt())
        // Each note stops before the next begins.
        val gapStart = (0.171 * ChimeSynth.SAMPLE_RATE).toInt()
        val gapEnd = (0.179 * ChimeSynth.SAMPLE_RATE).toInt()
        assertTrue((gapStart until gapEnd).all { pcm[it].toInt() == 0 })
    }

    @Test
    fun waveBarsBreatheBetweenAQuarterAndFull() {
        for (i in Wave.BARS.indices) {
            for (step in 0..340) {
                val scale = Wave.scale(i, step * 0.01f)
                assertTrue(scale in 0.25f..1f)
            }
        }
        // Bar 7 has no delay: at rest at 0 s, full at 1.7 s, at rest again at 3.4 s.
        assertEquals(0.25f, Wave.scale(7, 0f), 1e-4f)
        assertEquals(1f, Wave.scale(7, 1.7f), 1e-4f)
        assertEquals(0.25f, Wave.scale(7, 3.4f), 1e-4f)
    }
}
