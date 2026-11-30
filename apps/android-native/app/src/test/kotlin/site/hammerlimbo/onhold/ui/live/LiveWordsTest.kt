package site.hammerlimbo.onhold.ui.live

import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import site.hammerlimbo.onhold.call.CallSession
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.core.MapViewNode
import site.hammerlimbo.onhold.core.NodeKind
import site.hammerlimbo.onhold.core.OutcomeKind
import site.hammerlimbo.onhold.core.RecordingBranch
import site.hammerlimbo.onhold.core.Speaker
import site.hammerlimbo.onhold.core.advanceTo
import site.hammerlimbo.onhold.core.loadBundledAssets

class LiveWordsTest {
    private val assets = loadBundledAssets()

    private fun TestScope.session() = CallSession(assets, backgroundScope, Clock { testScheduler.currentTime })

    @Test
    fun formatsTheHoldTimeAsCallStateDoes() {
        assertEquals("0:00", LiveWords.formatDuration(0))
        assertEquals("0:09", LiveWords.formatDuration(9))
        assertEquals("1:05", LiveWords.formatDuration(65))
        assertEquals("59:59", LiveWords.formatDuration(3_599))
        assertEquals("1:00:00", LiveWords.formatDuration(3_600))
        assertEquals("1:02:03", LiveWords.formatDuration(3_723))
        assertEquals("0:00", LiveWords.formatDuration(-4))
    }

    @Test
    fun speaksTheHoldTimeInWords() {
        assertEquals("0 seconds", LiveWords.spokenDuration(0))
        assertEquals("1 second", LiveWords.spokenDuration(1))
        assertEquals("1 minute 5 seconds", LiveWords.spokenDuration(65))
        assertEquals("2 minutes", LiveWords.spokenDuration(120))
        assertEquals("1 hour 1 second", LiveWords.spokenDuration(3_601))
    }

    @Test
    fun timerLabelFollowsTheCall() {
        assertEquals("Hold time", LiveWords.timerLabel(CallStatus.InMenu, ended = false))
        assertEquals("On hold", LiveWords.timerLabel(CallStatus.OnHold, ended = false))
        assertEquals("Total hold", LiveWords.timerLabel(CallStatus.Ended, ended = true))
    }

    @Test
    fun theAgentIsLabelledSimulated() {
        assertEquals("Simulated agent", LiveWords.speaker(Speaker.Agent))
        val person = MapViewNode("p", "q", NodeKind.Outcome, OutcomeKind.Person, null, null, emptyList(), 3, true, true)
        assertTrue(LiveWords.heardWords(person).contains("simulated agent"))
    }

    @Test
    fun pathWordsMatchTheWeb() {
        assertEquals("Pressed 2", LiveWords.actionWords(MapViewAction.Key("2")))
        assertEquals("Waited", LiveWords.actionWords(MapViewAction.Wait))
        val prompt = MapViewNode("m", "s", NodeKind.Prompt, null, "For billing, press 2.", 0.9, emptyList(), 1, true, false)
        assertEquals("\u201CFor billing, press 2.\u201D", LiveWords.heardWords(prompt))
    }

    @Test
    fun headLineNamesThePathAfterTheStart() {
        val last = assets.views(RecordingBranch.Main).last()
        val segments = LiveWords.headSegments(last)
        assertEquals("Main menu", segments.first())
        assertTrue(segments.none { it == "Call start" })
    }

    @Test
    fun mapGivesUpRoomWhileAPersonAnswers() {
        // A tall phone (the store's 540×1080 dp), a typical one and a short one.
        assertEquals(486f, liveMapHeight(1_080f, LivePhase.Working))
        assertEquals(382.5f, liveMapHeight(850f, LivePhase.Working))
        assertEquals(290f, liveMapHeight(660f, LivePhase.Working))
        assertEquals(300f, liveMapHeight(1_080f, LivePhase.Answered))
        assertEquals(240f, liveMapHeight(850f, LivePhase.Answered))
        assertEquals(150f, liveMapHeight(660f, LivePhase.Answered))
        assertEquals(330f, liveMapHeight(850f, LivePhase.Ended))
        for (height in listOf(560f, 660f, 850f, 1_080f, 1_400f)) {
            assertTrue(liveMapHeight(height, LivePhase.Answered) <= liveMapHeight(height, LivePhase.Working))
        }
    }

    @Test
    fun outcomeOfACallTheUserEnded() = runTest {
        val session = session()
        session.start()
        advanceTo(20_000)
        assertNull(LiveWords.outcome(session.state.value))
        session.end()
        val state = session.state.value
        assertEquals(CallOutcome.EndedByUser, LiveWords.outcome(state))
        assertEquals("No summary: the call ended before one was written.", LiveWords.summaryText(state, CallOutcome.EndedByUser))
    }

    @Test
    fun outcomeOfAJoinedCall() = runTest {
        val session = session()
        session.start()
        advanceTo(55_000)
        assertTrue(session.join())
        // The main entries ended at 51 s, so the joined ending starts at the tap; its summary is 6.5 s on.
        advanceTo(55_000 + 6_500)
        val state = session.state.value
        assertEquals(CallOutcome.Joined, LiveWords.outcome(state))
        assertEquals(state.summary, LiveWords.summaryText(state, CallOutcome.Joined))
    }

    @Test
    fun outcomeOfAMissedCall() = runTest {
        val session = session()
        session.start()
        advanceTo(80_000 + 4_500)
        assertEquals(CallOutcome.Missed, LiveWords.outcome(session.state.value))
    }
}
