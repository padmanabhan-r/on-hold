package site.hammerlimbo.onhold.call

import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.RecordingBranch
import site.hammerlimbo.onhold.core.RecordingPosition
import site.hammerlimbo.onhold.core.advanceTo
import site.hammerlimbo.onhold.core.loadBundledAssets

/**
 * CallViewModel over a CallSession on the bundled Recording, in `runTest`
 * virtual time, every first call started at time 0. The session runs in the
 * test's backgroundScope with the test scheduler as its clock, as the app runs
 * it on the main thread with uptime.
 *
 * Offsets used, from recording.json: person_detected at 50 000, the last main
 * entry at 51 000; joined ends at +6 000 (summary +6 500); with no join the
 * Join_Window runs out at 80 000 and the missed ending ends by 84 500.
 *
 * **Validates: Requirements 3.1, 3.6, 3.7**
 */
@OptIn(ExperimentalCoroutinesApi::class)
class CallViewModelTest {
    private val assets = loadBundledAssets()
    private val main = assets.recording.main
    private val personAt = main.first { it.event is CallEventBody.PersonDetected }.offsetMs

    private fun TestScope.session() = CallSession(assets, backgroundScope, Clock { testScheduler.currentTime })

    private fun TestScope.viewModelOf(session: CallSession, store: ViewModelStore = ViewModelStore()) =
        ViewModelProvider.create(store, CallViewModel.factory(session))[CallViewModel::class]

    private fun TestScope.recordEvents(session: CallSession): MutableList<DeliveredEvent> {
        val seen = mutableListOf<DeliveredEvent>()
        backgroundScope.launch(start = CoroutineStart.UNDISPATCHED) { session.events.collect { seen += it } }
        return seen
    }

    @Test
    fun startDeliversEachMainEntryAtItsOffsetThroughTheState() = runTest {
        val vm = viewModelOf(session())
        assertNull(vm.liveCallId.value)
        val callId = checkNotNull(vm.start())
        assertEquals(callId, vm.liveCallId.value)

        for (offset in main.map { it.offsetMs }.distinct()) {
            val last = main.indexOfLast { it.offsetMs <= offset }
            if (offset > 0) {
                advanceTo(offset - 1)
                val before = vm.state.value.lastEvent?.position?.index ?: -1
                assertTrue("nothing at $offset is delivered before it", before < main.indexOfFirst { it.offsetMs == offset })
            }
            advanceTo(offset)
            val event = checkNotNull(vm.state.value.lastEvent)
            assertEquals(RecordingPosition(RecordingBranch.Main, last), event.position)
            assertEquals(offset, event.at)
            assertEquals(callId, event.callId)
            assertEquals(main[last].event, event.event)
            assertEquals(assets.viewAt(RecordingBranch.Main, last), vm.state.value.mapView)
        }
        assertEquals(callId, vm.liveCallId.value)
    }

    @Test
    fun startWhileLiveIsRefused() = runTest {
        val vm = viewModelOf(session())
        val callId = checkNotNull(vm.start())
        advanceTo(10_000)
        assertNull(vm.start())
        assertEquals(callId, vm.liveCallId.value)
    }

    @Test
    fun joinInsideTheWindowPlaysTheJoinedEnding() = runTest {
        val session = session()
        val vm = viewModelOf(session)
        val seen = recordEvents(session)
        vm.start()
        advanceTo(personAt + 10_000)
        assertNotNull(vm.state.value.joinSecondsLeft)
        assertTrue(vm.join())
        advanceTo(200_000)

        assertEquals(
            listOf(RecordingBranch.Main, RecordingBranch.Joined),
            seen.mapNotNull { it.position?.branch }.distinct(),
        )
        assertTrue(vm.state.value.userJoined)
        assertEquals(FinalCallStatus.Ended, vm.state.value.endedAs)
        // The Recording's own call_ended ended the call.
        assertNull(vm.liveCallId.value)
    }

    @Test
    fun endSendsOneCallEndedAndNothingAfter() = runTest {
        val session = session()
        val vm = viewModelOf(session)
        val seen = recordEvents(session)
        vm.start()
        advanceTo(20_000)
        vm.end()
        // The call is over at once, not on the next dispatch.
        assertNull(vm.liveCallId.value)
        assertEquals(FinalCallStatus.Ended, vm.state.value.endedAs)
        advanceTo(200_000)
        vm.end()

        val ended = seen.filter { it.event is CallEventBody.CallEnded }
        assertEquals(1, ended.size)
        assertEquals(CallEventBody.CallEnded(FinalCallStatus.Ended), ended.single().event)
        assertSame(ended.single(), seen.last())
        assertEquals(20_000L, seen.last().at)
    }

    @Test
    fun aRestartReplaysTheSameRecording() = runTest {
        val session = session()
        val vm = viewModelOf(session)
        val seen = recordEvents(session)
        val first = checkNotNull(vm.start())
        advanceTo(100_000)
        assertNull(vm.liveCallId.value)
        val firstPlay = seen.map { Triple(it.at, it.event, it.position) }
        val firstEnd = vm.state.value

        seen.clear()
        val second = checkNotNull(vm.start())
        assertNotEquals(first, second)
        assertEquals(second, vm.liveCallId.value)
        advanceTo(200_000)

        assertEquals(firstPlay, seen.map { Triple(it.at - 100_000, it.event, it.position) })
        assertTrue(seen.all { it.callId == second })
        assertEquals(firstEnd.copy(lastEvent = null), vm.state.value.copy(lastEvent = null))
        assertNull(vm.liveCallId.value)
    }

    @Test
    fun clearingTheViewModelLeavesTheCallRunning() = runTest {
        val session = session()
        val firstStore = ViewModelStore()
        val callId = checkNotNull(viewModelOf(session, firstStore).start())
        advanceTo(10_000)
        // The screen goes away (rotation, back): its ViewModel is cleared.
        firstStore.clear()
        advanceTo(personAt)

        // A new screen sees the same call, still live, and can join it.
        val vm = viewModelOf(session)
        assertEquals(callId, vm.liveCallId.value)
        assertEquals(main.indexOfLast { it.offsetMs <= personAt }, vm.state.value.lastEvent?.position?.index)
        assertTrue(vm.join())
        advanceTo(200_000)
        assertTrue(vm.state.value.userJoined)
        assertFalse(vm.join())
        assertNull(vm.liveCallId.value)
    }
}
