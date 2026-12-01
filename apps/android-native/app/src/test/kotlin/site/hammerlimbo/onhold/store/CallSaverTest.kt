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
        // As the web keeps them: a person answered, nobody ended it early, and how long it ran.
        assertEquals(true, record.answered)
        assertEquals(false, record.endedByYou)
        assertEquals(61, record.lengthSeconds)
    }

    @Test
    fun aRealCallIsSavedUnderItsCompanyWithItsLengthAndOwnPath() = runTest {
        var link: site.hammerlimbo.onhold.live.SocketEvents? = null
        val live = site.hammerlimbo.onhold.live.LiveCallSession(
            null,
            { events -> link = events; object : site.hammerlimbo.onhold.live.SocketLink {
                override fun send(text: String) = true
                override fun close() = Unit
            } },
            backgroundScope,
            Clock { testScheduler.currentTime },
            tickMs = null,
        )
        CallSaver(live.events, { live.state.value }, store, wallClock = { WALL + testScheduler.currentTime }, real = { live.companyName }).start(backgroundScope)
        live.begin("call-1", "WestJet")
        link!!.opened()
        fun say(seq: Int, at: Long, body: String) = link!!.message("""{"callId":"call-1","seq":$seq,"at":$at,$body}""")
        say(0, 0, """"type":"call_started","companyId":"westjet","goalLabel":"change a flight"""")
        advanceTo(4_000)
        say(1, 4_000, """"type":"menu_heard","text":"For bookings, press 2.","confidence":0.9""")
        say(2, 5_000, """"type":"key_pressed","keys":"2","reason":"Bookings"""")
        advanceTo(95_000)
        say(3, 95_000, """"type":"call_ended","status":"ended"""")
        advanceTo(96_000)
        val saved = awaitStore { it.calls.isNotEmpty() && it.menus.isNotEmpty() }
        val record = saved.calls.single()
        assertEquals(true, record.real)
        assertEquals("WestJet", record.companyName)
        assertEquals("westjet", record.companyId)
        assertEquals(95, record.lengthSeconds)
        assertEquals(0, record.holdSeconds)
        val menu = saved.menus.single()
        assertEquals("westjet", menu.companyId)
        assertEquals("WestJet", menu.companyName)
        // Its own path only: the call start and the menu it heard (the key's node comes with what followed it).
        assertEquals(listOf("start", "n1"), menu.mapView.nodes.map { it.id })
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
