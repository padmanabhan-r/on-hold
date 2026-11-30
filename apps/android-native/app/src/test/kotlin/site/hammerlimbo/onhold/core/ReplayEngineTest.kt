package site.hammerlimbo.onhold.core

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit tests of ReplayEngine on the bundled Recording, in `runTest` virtual
 * time, every call started at time 0 (task 2.9).
 *
 * The bundled Recording's offsets, from recording.json:
 * - main: call_started 0, menus and keys 800–9 500, on_hold 14 000,
 *   transcript lines 16 000, 32 000 and 49 500, person_detected 50 000, and
 *   the last main entry (an assistant line) at 51 000.
 * - joined: user_joined 0, call_ended{ended} 6 000, summary 6 500.
 * - missed: assistant line 0, call_ended{missed} 4 000, summary 4 500.
 * With no join, the Join_Window runs out at 50 000 + 30 000 = 80 000, so the
 * missed ending plays at 80 000, 84 000 and 84 500.
 *
 * **Validates: Requirements 3.2, 3.6, 3.7**
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ReplayEngineTest {
    private val assets = loadBundledAssets()
    private val recording = assets.recording

    private fun TestScope.engine() = ReplayEngine(assets, backgroundScope, Clock { testScheduler.currentTime })

    /** A delivered event with its call-specific parts (callId, absolute time) taken out. */
    private data class Played(val seq: Int, val offset: Long, val event: CallEventBody, val position: RecordingPosition?)

    private fun played(engine: ReplayEngine, startAt: Long) =
        engine.delivered.map { Played(it.seq, it.at - startAt, it.event, it.position) }

    private fun branches(engine: ReplayEngine) = engine.delivered.mapNotNull { it.position?.branch }.distinct()

    // --- A restart replays the same Recording (Req 3.7) ---

    @Test
    fun aRestartAfterAFinishedCallReplaysTheSameRecording() = runTest {
        val engine = engine()
        val first = checkNotNull(engine.start())
        advanceTo(100_000)
        assertFalse(engine.isLive)
        val firstPlay = played(engine, startAt = 0)
        val firstState = engine.state.value

        val second = checkNotNull(engine.start())
        assertNotEquals(first, second)
        assertEquals(second, engine.callId)
        // The screen starts over: nothing delivered, the start tree drawn.
        assertEquals(CallScreenState.initial(assets.mapViews.main.first()), engine.stateAt(100_000))
        assertTrue(engine.isLive)

        advanceTo(200_000)
        // Same events, same offsets from the start, same positions, seq from 0 again.
        assertEquals(firstPlay, played(engine, startAt = 100_000))
        assertTrue(engine.delivered.all { it.callId == second })
        assertEquals(firstState.copy(lastEvent = null), engine.state.value.copy(lastEvent = null))
    }

    @Test
    fun aRestartAfterAJoinedCallDoesNotCarryTheJoinOver() = runTest {
        val engine = engine()
        engine.start()
        advanceTo(60_000)
        assertTrue(engine.join())
        advanceTo(100_000)
        assertEquals(listOf(RecordingBranch.Main, RecordingBranch.Joined), branches(engine))

        engine.start()
        advanceTo(200_000)
        // No tap this time, so the Join_Window chooses missed, as on a fresh call.
        assertEquals(listOf(RecordingBranch.Main, RecordingBranch.Missed), branches(engine))
        assertFalse(engine.state.value.joinRequested)
        assertFalse(engine.state.value.userJoined)
        assertEquals(recording.main.size + recording.missed.size, engine.delivered.size)
    }

    @Test
    fun aRestartAfterEndLeavesNoTimerOfTheOldCallRunning() = runTest {
        val engine = engine()
        val first = engine.start()
        advanceTo(20_000)
        engine.end()
        val second = checkNotNull(engine.start())

        advanceTo(120_000)
        // Only the new call's events, each once, at 20 000 + its offset.
        assertTrue(engine.delivered.all { it.callId == second && it.callId != first })
        assertEquals(engine.delivered.indices.toList(), engine.delivered.map { it.seq })
        assertEquals(
            recording.main.map { 20_000 + it.offsetMs } + recording.missed.map { 100_000 + it.offsetMs },
            engine.delivered.map { it.at },
        )
    }

    // --- join() outside the Join_Window is ignored (Req 3.2) ---

    @Test
    fun aJoinBeforeAPersonAnswersIsIgnored() = runTest {
        val engine = engine()
        engine.start()
        advanceTo(49_999) // on hold; person_detected comes at 50 000
        assertFalse(engine.join())
        assertFalse(engine.state.value.joinRequested)
        advanceTo(100_000)
        assertEquals(listOf(RecordingBranch.Main, RecordingBranch.Missed), branches(engine))
    }

    @Test
    fun aJoinWithOneSecondLeftCountsButAJoinWhenTheWindowRunsOutIsIgnored() = runTest {
        // Two calls started together at 0.
        val inTime = engine()
        val late = engine()
        inTime.start()
        late.start()

        // At 79 999 joinSecondsLeft is 30 - floor(29 999 / 1000) = 1: the join counts.
        advanceTo(79_999)
        assertTrue(inTime.join())

        // At 80 000 it is 30 - 30 = 0: ignored, and the window's timer plays missed.
        advanceTo(80_000)
        assertFalse(late.join())
        assertFalse(late.state.value.joinRequested)
        advanceTo(100_000)
        assertEquals(listOf(RecordingBranch.Main, RecordingBranch.Joined), branches(inTime))
        assertEquals(listOf(RecordingBranch.Main, RecordingBranch.Missed), branches(late))
    }

    @Test
    fun aJoinAfterTheCallEndedIsIgnored() = runTest {
        val engine = engine()
        engine.start()
        advanceTo(85_000) // the missed ending's call_ended came at 84 000
        val delivered = engine.delivered.size
        assertFalse(engine.join())
        advanceTo(100_000)
        assertEquals(delivered, engine.delivered.size)
        assertFalse(engine.state.value.joinRequested)
        assertEquals(FinalCallStatus.Missed, engine.state.value.endedAs)
    }

    @Test
    fun aJoinBeforeAnyCallIsIgnored() = runTest {
        val engine = engine()
        assertFalse(engine.join())
        assertTrue(engine.delivered.isEmpty())
    }

    // --- end() after the call has ended does nothing (Req 3.6) ---

    @Test
    fun endAfterTheRecordingsCallEndedDoesNotCutOffTheSummary() = runTest {
        val engine = engine()
        engine.start()
        advanceTo(84_200) // call_ended{missed} at 84 000, summary due at 84 500
        assertFalse(engine.isLive)
        val before = engine.delivered.toList()
        engine.end()
        assertEquals(before, engine.delivered)
        advanceTo(100_000)
        assertEquals(before.size + 1, engine.delivered.size)
        assertTrue(engine.delivered.last().event is CallEventBody.Summary)
        assertEquals(84_500L, engine.delivered.last().at)
        assertEquals(1, engine.delivered.count { it.event is CallEventBody.CallEnded })
        assertEquals(FinalCallStatus.Missed, engine.state.value.endedAs)
    }

    @Test
    fun endAfterAFinishedCallDoesNothing() = runTest {
        val engine = engine()
        engine.start()
        advanceTo(60_000)
        engine.join()
        advanceTo(100_000) // the joined ending finished at 66 500
        val before = engine.delivered.toList()
        val state = engine.state.value
        engine.end()
        advanceTo(120_000)
        assertEquals(before, engine.delivered)
        assertEquals(state, engine.state.value)
        assertEquals(FinalCallStatus.Ended, state.endedAs)
    }

    @Test
    fun endBeforeAnyCallDoesNothing() = runTest {
        val engine = engine()
        engine.end()
        assertTrue(engine.delivered.isEmpty())
        assertNull(engine.callId)
        assertNotNull(engine.start())
    }

    // --- holdSeconds and joinSecondsLeft match call-state.ts at fixed times (Req 3.7) ---

    /**
     * One fixed time. The expected values are the web's formulas in
     * apps/web/src/calls/call-state.ts worked by hand on the bundled Recording:
     * - `holdSeconds` (lines 199–206): the sum over holds of
     *   max(0, floor((end - from) / 1000)), with end = `to`, or `now` while
     *   the hold is open. A hold opens on on_hold and closes at the next event
     *   that changes the Call_Status (`reduceEvent`, lines 151–158).
     * - `joinSecondsLeft` (lines 210–214): null before person_detected, else
     *   min(30, max(0, 30 - floor((now - personAt) / 1000))), with
     *   DEMO_JOIN_WINDOW_SECONDS = 30 (packages/protocol/src/recording.ts).
     * - The status from `statusAfter` (lines 121–139).
     * - A join counts only while status is person_answered and
     *   joinSecondsLeft > 0 (`join_requested`, lines 111–116).
     *
     * They were confirmed by running the web's own `reduceCall`, `holdSeconds`
     * and `joinSecondsLeft` under Node on the First_Recording, with each event
     * at the time the engine delivers it and a tick at each of these times.
     *
     * [checkFlow] also checks [ReplayEngine.state]: true where the screen must
     * show the value at that moment, because the 250 ms ticker or an event
     * fires then and the call is still live.
     */
    private data class Row(
        val at: Long,
        val status: CallStatus?,
        val holdSeconds: Int,
        val joinSecondsLeft: Int?,
        val checkFlow: Boolean,
    )

    private fun TestScope.checkRows(engine: ReplayEngine, rows: List<Row>, label: String, beforeRow: (Row) -> Unit = {}) {
        for (row in rows) {
            advanceTo(row.at)
            beforeRow(row)
            val at = engine.stateAt(row.at)
            val where = "$label at ${row.at}"
            assertEquals("$where: status", row.status, at.status)
            assertEquals("$where: holdSeconds", row.holdSeconds, at.holdSeconds)
            assertEquals("$where: joinSecondsLeft", row.joinSecondsLeft, at.joinSecondsLeft)
            if (row.checkFlow) {
                val shown = engine.state.value
                assertEquals("$where: shown holdSeconds", row.holdSeconds, shown.holdSeconds)
                assertEquals("$where: shown joinSecondsLeft", row.joinSecondsLeft, shown.joinSecondsLeft)
            }
        }
    }

    @Test
    fun holdAndJoinCountdownWhenNobodyJoins() = runTest {
        val engine = engine()
        engine.start()
        val p = CallStatus.PersonAnswered
        checkRows(
            engine,
            listOf(
                Row(0, CallStatus.Dialling, 0, null, true), // call_started at 0
                Row(13_999, CallStatus.InMenu, 0, null, false), // before on_hold
                Row(14_000, CallStatus.OnHold, 0, null, true), // hold opens: floor(0 / 1000) = 0
                Row(14_999, CallStatus.OnHold, 0, null, false), // floor(999 / 1000) = 0
                Row(15_000, CallStatus.OnHold, 1, null, true), // floor(1000 / 1000) = 1
                Row(32_500, CallStatus.OnHold, 18, null, true), // mid-hold: floor(18 500 / 1000) = 18
                Row(49_999, CallStatus.OnHold, 35, null, false), // floor(35 999 / 1000) = 35
                // person_detected closes the hold at 50 000: floor(36 000 / 1000) = 36, and
                // the window opens: 30 - floor(0 / 1000) = 30.
                Row(50_000, p, 36, 30, true),
                Row(50_001, p, 36, 30, false), // 30 - floor(1 / 1000) = 30
                Row(50_999, p, 36, 30, false), // 30 - floor(999 / 1000) = 30
                Row(51_000, p, 36, 29, true), // 30 - floor(1000 / 1000) = 29
                Row(79_000, p, 36, 1, true), // 30 - 29 = 1
                Row(79_999, p, 36, 1, false), // 30 - floor(29 999 / 1000) = 1
                Row(80_000, p, 36, 0, true), // 30 - 30 = 0; the missed ending's first line, status unchanged
                Row(84_000, CallStatus.Missed, 36, 0, true), // call_ended{missed}; max(0, 30 - 34) = 0
                Row(84_500, CallStatus.Missed, 36, 0, false), // summary
                Row(99_000, CallStatus.Missed, 36, 0, false),
            ),
            "missed",
        )
    }

    @Test
    fun holdAndJoinCountdownAfterAJoin() = runTest {
        val engine = engine()
        engine.start()
        checkRows(
            engine,
            listOf(
                Row(59_999, CallStatus.PersonAnswered, 36, 21, false), // 30 - floor(9 999 / 1000) = 21
                // Joined at 60 000, after the last main entry (51 000), so user_joined is delivered at once.
                Row(60_000, CallStatus.Joined, 36, 20, true), // 30 - 10 = 20
                Row(66_000, CallStatus.Ended, 36, 14, true), // call_ended{ended}; 30 - 16 = 14
                Row(66_500, CallStatus.Ended, 36, 14, false), // summary; 30 - floor(16 500 / 1000) = 14
                Row(70_000, CallStatus.Ended, 36, 10, false), // 30 - 20 = 10
                Row(99_000, CallStatus.Ended, 36, 0, false), // max(0, 30 - 49) = 0
            ),
            "joined",
        ) { row -> if (row.at == 60_000L) assertTrue(engine.join()) }
    }

    @Test
    fun holdAndJoinCountdownAfterEndOnHold() = runTest {
        val engine = engine()
        engine.start()
        advanceTo(20_000)
        engine.end() // call_ended{ended} at 20 000 closes the hold opened at 14 000
        checkRows(
            engine,
            listOf(
                Row(20_000, CallStatus.Ended, 6, null, true), // floor(6 000 / 1000) = 6; no person yet
                Row(99_000, CallStatus.Ended, 6, null, false), // the closed hold stops counting
            ),
            "end on hold",
        )
    }

    @Test
    fun holdAndJoinCountdownAfterEndWhileAPersonWaits() = runTest {
        val engine = engine()
        engine.start()
        advanceTo(55_000)
        engine.end()
        checkRows(
            engine,
            listOf(
                Row(55_000, CallStatus.Ended, 36, 25, true), // the hold closed at 50 000; 30 - 5 = 25
                Row(90_000, CallStatus.Ended, 36, 0, false), // max(0, 30 - 40) = 0
            ),
            "end with a person",
        )
    }
}
