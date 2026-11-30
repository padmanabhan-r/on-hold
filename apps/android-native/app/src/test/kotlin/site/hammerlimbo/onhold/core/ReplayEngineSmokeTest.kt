package site.hammerlimbo.onhold.core

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * A smoke test of ReplayEngine on the bundled Recording, in virtual time. The
 * properties (tasks 2.5–2.8) and the unit tests (task 2.9) cover it in full.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ReplayEngineSmokeTest {
    private val assets = DemoAssets.load { name -> File("src/main/assets", name).inputStream() }
    private val recording = assets.recording

    private fun TestScope.engine() = ReplayEngine(assets, backgroundScope, Clock { testScheduler.currentTime })

    private fun TestScope.advanceTo(ms: Long) {
        advanceTimeBy(ms - testScheduler.currentTime)
        runCurrent()
    }

    private fun times(engine: ReplayEngine, branch: RecordingBranch) =
        engine.delivered.filter { it.position?.branch == branch }.map { it.at }

    @Test
    fun joiningPlaysTheJoinedEndingAfterTheLastMainEntry() = runTest {
        val engine = engine()
        assertTrue(engine.start() != null)
        advanceTo(55_000)
        assertEquals(recording.main.map { it.offsetMs }, times(engine, RecordingBranch.Main))
        assertEquals(CallStatus.PersonAnswered, engine.state.value.status)
        assertEquals(25, engine.state.value.joinSecondsLeft)

        assertTrue(engine.join())
        // The offset-0 user_joined is delivered at once.
        assertEquals(CallEventBody.UserJoined, engine.delivered.last().event)
        assertFalse(engine.join())
        advanceTo(testScheduler.currentTime + 200_000) // advanceUntilIdle ignores backgroundScope timers

        assertEquals(recording.joined.map { 55_000 + it.offsetMs }, times(engine, RecordingBranch.Joined))
        assertTrue(times(engine, RecordingBranch.Missed).isEmpty())
        val state = engine.state.value
        assertEquals(FinalCallStatus.Ended, state.endedAs)
        assertEquals(36, state.holdSeconds) // on hold from 14 s to the person at 50 s
        assertEquals(assets.viewAt(RecordingBranch.Joined, recording.joined.lastIndex), state.mapView)
        assertTrue(state.summary!!.isNotEmpty())
        assertEquals(engine.delivered.indices.toList(), engine.delivered.map { it.seq })
    }

    @Test
    fun aJoinBeforeTheLastMainEntryWaitsForIt() = runTest {
        val engine = engine()
        engine.start()
        advanceTo(50_500)
        assertTrue(engine.join())
        assertTrue(times(engine, RecordingBranch.Joined).isEmpty())
        advanceTo(51_000)
        assertEquals(51_000L, times(engine, RecordingBranch.Joined).first())
    }

    @Test
    fun noJoinPlaysTheMissedEndingWhenTheWindowRunsOut() = runTest {
        val engine = engine()
        engine.start()
        advanceTo(testScheduler.currentTime + 200_000) // advanceUntilIdle ignores backgroundScope timers
        assertEquals(recording.missed.map { 80_000 + it.offsetMs }, times(engine, RecordingBranch.Missed))
        assertEquals(FinalCallStatus.Missed, engine.state.value.endedAs)
        assertEquals(0, engine.state.value.joinSecondsLeft)
    }

    @Test
    fun endSendsOneCallEndedAndARestartReplaysTheRecording() = runTest {
        val engine = engine()
        val first = engine.start()
        advanceTo(20_000)
        assertNull(engine.start()) // a call is live
        assertEquals(6, engine.state.value.holdSeconds) // the ticker moved it: on hold since 14 s
        engine.end()
        engine.end()
        advanceTo(testScheduler.currentTime + 200_000) // advanceUntilIdle ignores backgroundScope timers
        val ended = engine.delivered.filter { it.event is CallEventBody.CallEnded }
        assertEquals(listOf(CallEventBody.CallEnded(FinalCallStatus.Ended)), ended.map { it.event })
        assertEquals(ended.single(), engine.delivered.last())
        assertNull(ended.single().position)
        assertEquals(6, engine.stateAt(99_000).holdSeconds) // the hold closed at the end

        val second = engine.start()
        assertNotEquals(first, second)
        assertNull(engine.state.value.status)
        advanceTo(testScheduler.currentTime + 51_000)
        assertEquals(recording.main.map { it.event }, engine.delivered.map { it.event })
    }
}
