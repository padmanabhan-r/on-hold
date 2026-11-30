package site.hammerlimbo.onhold.ui.splash

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The splash's keyframes, which follow the web's splash.css. p is the
 * progress, 0 to 1 over 2.8 s; 1% = 28 ms.
 */
class SplashTimelineTest {
    private val t = SplashTimeline

    private fun at(ms: Long) = ms.toFloat() / SPLASH_MS

    @Test
    fun itNeverRunsPastThreeSeconds() {
        assertTrue(SPLASH_MS <= 3_000L)
        assertTrue(SPLASH_STILL_MS <= 3_000L)
    }

    @Test
    fun theFinalFrameIsTheStillFrame() {
        // With the system's animations removed, progress is 1 from the start.
        assertEquals(1f, t.theirs(1f), 0f)
        assertEquals(PartState(1f, 1f), t.ours(1f))
        assertEquals(PartState(1f, 1f), t.person(1f))
        assertEquals(1f, t.word(1f), 0f)
        assertEquals(LineState(1f, 1f), t.live(1f))
        assertEquals(0f, t.wire(1f).alpha, 0f)
        assertEquals(0f, t.racer(1f).alpha, 0f)
        assertEquals(0f, t.ring(1f), 0f)
        assertEquals(0f, t.tick1(1f).alpha, 0f)
        assertEquals(0f, t.tick2(1f).alpha, 0f)
        assertTrue(t.key1Lit(1f) && t.key2Lit(1f))
        // The still frame stays opaque; the moving one has faded out by its end.
        assertEquals(1f, t.screenAlpha(1f, still = true), 0f)
        assertEquals(1f, t.stageAlpha(1f, still = true), 0f)
        assertEquals(0f, t.screenAlpha(1f, still = false), 0f)
    }

    @Test
    fun theBeatsComeInTheWebsOrder() {
        // 0 to 0.6 s: the grey line runs to their robot, and nothing of ours is there yet.
        assertEquals(1f, t.wire(at(600)).drawn, 0.01f)
        assertEquals(0f, t.ours(at(590)).alpha, 0f)
        // 0.6 to 1.6 s: our robot pops in, two keys are pressed in turn, the ring turns.
        assertTrue(t.ours(at(800)).alpha > 0.9f)
        assertFalse(t.key2Lit(at(1_100)))
        assertTrue(t.key2Lit(at(1_120)))
        assertFalse(t.key1Lit(at(1_400)))
        assertTrue(t.key1Lit(at(1_420)))
        assertTrue(t.ring(at(1_300)) > 0.99f)
        assertTrue(t.tick2(at(1_000)).alpha > 0.99f)
        assertTrue(t.tick1(at(1_300)).alpha > 0.99f)
        // 1.6 to 2.2 s: the green line through to the person, the wordmark settles.
        assertEquals(0f, t.live(at(1_590)).alpha, 0f)
        assertEquals(1f, t.live(at(2_000)).drawn, 0.001f)
        assertTrue(t.person(at(2_100)).alpha > 0.99f)
        assertTrue(t.word(at(2_200)) > 0.99f)
        // A held final frame, then the fade from 2.5 s.
        assertEquals(1f, t.screenAlpha(at(2_490), still = false), 0f)
        assertTrue(t.screenAlpha(at(2_700), still = false) < 0.5f)
    }

    @Test
    fun theHoldRingLightsEachLampOnceInTurn() {
        // Lamp 0 peaks at 41.96% (about 1.175 s), each later lamp 33 ms after the one before.
        assertEquals(1f, t.chase(0.4196f, 0), 0.001f)
        assertEquals(1f, t.chase(0.4196f + 33f / SPLASH_MS, 1), 0.001f)
        assertEquals(0.25f, t.chase(0.3f, 5), 0.001f)
        assertEquals(0.25f, t.chase(0.9f, 11), 0.001f)
    }
}
