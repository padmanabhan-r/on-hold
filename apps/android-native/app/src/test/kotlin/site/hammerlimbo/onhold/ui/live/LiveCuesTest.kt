package site.hammerlimbo.onhold.ui.live

import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import site.hammerlimbo.onhold.call.CallSession
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.core.advanceTo
import site.hammerlimbo.onhold.core.loadBundledAssets

/** The haptics and chime fire once per event, over the bundled Recording in virtual time. */
class LiveCuesTest {
    private val assets = loadBundledAssets()
    private val main = assets.recording.main

    private fun TestScope.session() = CallSession(assets, backgroundScope, Clock { testScheduler.currentTime })

    /** Reads the session at each main offset, as the screen does on each state change. */
    @Test
    fun eachKeyPressAndTheAnswerCueOnce() = runTest {
        val session = session()
        session.start()
        var mark = CueMark.after(session.delivered)
        val cues = mutableListOf<Cue>()
        for (offset in main.map { it.offsetMs }.distinct()) {
            advanceTo(offset)
            val read = LiveCues.read(mark, session.delivered, testScheduler.currentTime)
            cues += read.cues
            mark = read.mark
            // Reading again with nothing new, as a recomposition or rotation does, gives nothing.
            assertEquals(emptyList<Cue>(), LiveCues.read(mark, session.delivered, testScheduler.currentTime).cues)
        }
        val keys = main.count { it.event is CallEventBody.KeyPressed }
        assertEquals(List(keys) { Cue.KeyPress } + Cue.PersonAnswered, cues)
    }

    @Test
    fun eventsMissedWhileAwayGiveNoCue() = runTest {
        val session = session()
        session.start()
        val mark = CueMark.after(session.delivered)
        // Away from 0 to 52 s: every key press and the answer are older than FRESH_MS by then.
        advanceTo(52_000)
        val read = LiveCues.read(mark, session.delivered, testScheduler.currentTime)
        assertTrue(read.cues.isEmpty())
        assertEquals(session.delivered.size, read.mark.count)
    }

    @Test
    fun aNewCallIsReadFromItsStart() = runTest {
        val session = session()
        session.start()
        advanceTo(10_000)
        session.end()
        val mark = CueMark.after(session.delivered)
        session.start()
        advanceTo(10_000 + main.first { it.event is CallEventBody.KeyPressed }.offsetMs)
        val read = LiveCues.read(mark, session.delivered, testScheduler.currentTime)
        assertEquals(listOf(Cue.KeyPress), read.cues)
        assertEquals(session.delivered.first().callId, read.mark.callId)
    }
}
