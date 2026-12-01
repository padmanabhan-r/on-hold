package site.hammerlimbo.onhold.store

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import site.hammerlimbo.onhold.call.CallSession
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.advanceTo
import site.hammerlimbo.onhold.core.loadBundledAssets
import java.io.File

/**
 * A replayed demo call, in virtual time, saved to a real DataStore file when
 * it ends: one menu under its company and one call record.
 *
 * **Validates: Requirement 7.1**
 */
class CallSaverTest {
    @get:Rule val folder = TemporaryFolder()

    private val assets = loadBundledAssets()
    private val io = Job()
    private val store by lazy { SavedStore.open(File(folder.newFolder(), "saved.json"), CoroutineScope(Dispatchers.IO + io)) }

    @After
    fun close() = io.cancel()

    private fun TestScope.session(): CallSession {
        val session = CallSession(assets, backgroundScope, Clock { testScheduler.currentTime })
        // Wall time is the virtual time plus a fixed date, so the saved dates are known.
        CallSaver(session.events, { session.state.value }, store, wallClock = { WALL + testScheduler.currentTime }).start(backgroundScope)
        return session
    }

    /** Waits, in real time, until the store holds a state that satisfies [done]. */
    private suspend fun awaitStore(done: (SavedState) -> Boolean): SavedState =
        withContext(Dispatchers.Default) { withTimeout(10_000) { store.state.first(done) } }

    @Test
    fun aJoinedCallSavesOneMenuAndOneRecordWithItsSummary() = runTest {
        val session = session()
        val callId = checkNotNull(session.start())
        advanceTo(55_000)
        session.join()
        advanceTo(70_000)

        val saved = awaitStore { state -> state.calls.singleOrNull()?.summary != null }
        val end = session.state.value
        // Joined at 55 s, after the last main entry, so the ending starts then and call_ended comes at 61 s.
        assertEquals(listOf(SavedMenu("demo-helpline", end.mapView, WALL + 61_000)), saved.menus)
        val record = saved.calls.single()
        assertEquals("$callId@$WALL", record.id)
        assertEquals(WALL, record.startedAt)
        assertEquals("demo-helpline", record.companyId)
        assertEquals(FinalCallStatus.Ended, record.outcome)
        assertEquals(end.holdSeconds, record.holdSeconds)
        assertEquals(36, record.holdSeconds)
        assertEquals(end.pathSoFar, record.path)
        assertEquals(end.summary, record.summary)
        assertEquals(true, record.joined)
        assertEquals(end.mapView, record.mapView)
    }

    @Test
    fun aMissedCallIsSavedAsMissed() = runTest {
        val session = session()
        session.start()
        advanceTo(90_000)
        val saved = awaitStore { state -> state.calls.singleOrNull()?.summary != null }
        assertEquals(1, saved.menus.size)
        assertEquals(FinalCallStatus.Missed, saved.calls.single().outcome)
        assertEquals(false, saved.calls.single().joined)
    }

    @Test
    fun endingEarlyStillSavesTheMenuSoFar() = runTest {
        val session = session()
        session.start()
        advanceTo(9_000)
        session.end()
        advanceTo(20_000)
        val saved = awaitStore { state -> state.calls.isNotEmpty() }
        val record = saved.calls.single()
        assertEquals(FinalCallStatus.Ended, record.outcome)
        assertEquals(0, record.holdSeconds)
        assertNull(record.summary)
        assertEquals(2, record.path.size)
        assertEquals(session.state.value.mapView, saved.menus.single().mapView)
    }

    @Test
    fun aReturnCallAddsARecordAndKeepsOneMenu() = runTest {
        val session = session()
        session.start()
        advanceTo(9_000)
        session.end()
        advanceTo(10_000)
        awaitStore { it.calls.size == 1 }
        session.start()
        advanceTo(100_000)
        val saved = awaitStore { state -> state.calls.size == 2 && state.calls.last().summary != null }
        assertEquals(1, saved.menus.size)
        assertEquals(listOf(FinalCallStatus.Ended, FinalCallStatus.Missed), saved.calls.map { it.outcome })
        assertEquals(session.state.value.mapView, saved.menus.single().mapView)
    }

    private companion object {
        /** 1 Dec 2026, 00:00 UTC. */
        const val WALL = 1_796_083_200_000L
    }
}
