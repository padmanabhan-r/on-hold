package site.hammerlimbo.onhold.live

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.core.LiveEvents
import site.hammerlimbo.onhold.core.NodeKind
import site.hammerlimbo.onhold.core.OutcomeKind
import site.hammerlimbo.onhold.map.LivePathView

/** A socket the test drives: it records what the session sent and lets the test answer. */
private class FakeSocket : SocketConnector {
    var events: SocketEvents? = null
    val sent = mutableListOf<String>()
    var opens = 0

    override fun connect(events: SocketEvents): SocketLink {
        this.events = events
        opens += 1
        return object : SocketLink {
            override fun send(text: String): Boolean = sent.add(text)

            override fun close() = Unit
        }
    }

    fun types(): List<String> = sent.map { Json.parseToJsonElement(it).jsonObject["type"]!!.jsonPrimitive.content }
}

private fun event(seq: Int, at: Long, body: String, id: String = "call-1") =
    """{"callId":"$id","seq":$seq,"at":$at,$body}"""

@OptIn(ExperimentalCoroutinesApi::class)
class LiveCallSessionTest {
    private fun TestScope.session(socket: FakeSocket): LiveCallSession =
        LiveCallSession(null, socket, this, Clock { testScheduler.currentTime }, tickMs = null)

    @Test
    fun `resumes from the start, delivers in order and asks again after a gap`() = runTest {
        val socket = FakeSocket()
        val live = session(socket)
        live.begin("call-1", "Apple Support")
        socket.events!!.opened()
        runCurrent()
        assertEquals(listOf("resume"), socket.types())
        socket.events!!.message(event(0, 1_000_000, """"type":"call_started","companyId":"apple-support","goalLabel":"applecare""""))
        socket.events!!.message(event(2, 1_005_000, """"type":"on_hold""""))
        runCurrent()
        assertEquals(1, live.delivered.size)
        assertEquals(listOf("resume", "resume"), socket.types())
        socket.events!!.message(event(1, 1_002_000, """"type":"call_answered""""))
        socket.events!!.message(event(1, 1_002_000, """"type":"call_answered""""))
        socket.events!!.message(event(2, 1_005_000, """"type":"on_hold""""))
        runCurrent()
        assertEquals(listOf(0, 1, 2), live.delivered.map { it.seq })
        assertEquals(CallStatus.OnHold, live.state.value.status)
    }

    @Test
    fun `moves server times onto the phone's clock by the first event's skew`() = runTest {
        val socket = FakeSocket()
        val live = session(socket)
        advanceTimeBy(500)
        live.begin("call-1", "Costco")
        socket.events!!.opened()
        socket.events!!.message(event(0, 9_000_000, """"type":"call_started","companyId":"costco","goalLabel":"membership""""))
        socket.events!!.message(event(1, 9_004_000, """"type":"on_hold""""))
        runCurrent()
        assertEquals(500L, live.delivered[0].at)
        assertEquals(500L, live.delivered[1].at)
        advanceTimeBy(10_000)
        // The hold counts on the phone's clock from the on_hold.
        assertTrue(live.state.value.status == CallStatus.OnHold)
    }

    @Test
    fun `reconnects after a lost connection and resumes after the last event`() = runTest {
        val socket = FakeSocket()
        val live = session(socket)
        live.begin("call-1", "WestJet")
        socket.events!!.opened()
        socket.events!!.message(event(0, 1, """"type":"call_started","companyId":"westjet","goalLabel":"baggage""""))
        runCurrent()
        socket.events!!.closed()
        runCurrent()
        assertEquals(Connection.Reconnecting, live.connection.value)
        advanceTimeBy(600)
        assertEquals(2, socket.opens)
        socket.events!!.opened()
        runCurrent()
        val last = Json.parseToJsonElement(socket.sent.last()).jsonObject
        assertEquals("resume", last["type"]!!.jsonPrimitive.content)
        assertEquals("0", last["afterSeq"]!!.jsonPrimitive.content)
    }

    @Test
    fun `skips an unknown type and a malformed event`() = runTest {
        val socket = FakeSocket()
        val live = session(socket)
        live.begin("call-1", "Apple Support")
        socket.events!!.opened()
        socket.events!!.message(event(0, 1, """"type":"something_new""""))
        socket.events!!.message(event(0, 1, """"type":"menu_heard","text":"","confidence":0.9"""))
        socket.events!!.message("not json")
        runCurrent()
        assertTrue(live.delivered.isEmpty())
    }

    @Test
    fun `steps over a newer server's event type in order, with no endless resume`() = runTest {
        val socket = FakeSocket()
        val live = session(socket)
        live.begin("call-1", "Apple Support")
        socket.events!!.opened()
        socket.events!!.message(event(0, 1_000_000, """"type":"call_started","companyId":"apple-support","goalLabel":"applecare""""))
        socket.events!!.message(event(1, 1_001_000, """"type":"step_labelled","text":"Main menu words","label":"Main menu""""))
        socket.events!!.message(event(2, 1_002_000, """"type":"call_answered""""))
        runCurrent()
        assertEquals(listOf(0, 2), live.delivered.map { it.seq })
        assertEquals(listOf("resume"), socket.types())
    }

    @Test
    fun `ends, listens, takes over and hands back by sending to the server`() = runTest {
        val socket = FakeSocket()
        val live = session(socket)
        live.begin("call-1", "Apple Support")
        socket.events!!.opened()
        runCurrent()
        live.listen(true)
        live.takeOver()
        live.handBack()
        live.end()
        assertEquals(listOf("resume", "listen", "take_over", "hand_back", "end"), socket.types())
        assertTrue(live.listening.value)
        assertFalse(live.join())
    }

    @Test
    fun `counts the join window from join_window_opened and clears the call when it ends`() = runTest {
        val socket = FakeSocket()
        val live = session(socket)
        live.begin("call-1", "Costco")
        socket.events!!.opened()
        socket.events!!.message(event(0, 0, """"type":"call_started","companyId":"costco","goalLabel":"membership""""))
        socket.events!!.message(event(1, 30_000, """"type":"person_detected","confidence":0.95"""))
        socket.events!!.message(event(2, 43_000, """"type":"join_window_opened","seconds":30"""))
        runCurrent()
        advanceTimeBy(10_000)
        socket.events!!.message(event(3, 53_000, """"type":"transcript_line","text":"Thanks for waiting","speaker":"agent""""))
        runCurrent()
        // Opened at 43 s (server), now 10 s later on the phone's clock: 20 left.
        assertEquals(20, live.state.value.joinSecondsLeft)
        socket.events!!.message(event(4, 73_000, """"type":"call_ended","status":"missed""""))
        runCurrent()
        assertNull(live.liveCallId.value)
        assertEquals(CallStatus.Missed, live.state.value.status)
    }

    @Test
    fun `every call has a new map, so a second call draws only its own path`() = runTest {
        val socket = FakeSocket()
        val live = session(socket)
        live.begin("call-1", "Apple Support")
        socket.events!!.opened()
        socket.events!!.message(event(0, 0, """"type":"call_started","companyId":"apple-support","goalLabel":"applecare""""))
        socket.events!!.message(event(1, 1, """"type":"menu_heard","text":"Voice assistant","confidence":0.9"""))
        socket.events!!.message(event(2, 2, """"type":"on_hold""""))
        socket.events!!.message(event(3, 3, """"type":"call_ended","status":"ended""""))
        runCurrent()
        assertEquals(3, live.state.value.mapView.nodes.size)
        live.begin("call-2", "Apple Support")
        assertEquals(1, live.state.value.mapView.nodes.size)
        socket.events!!.opened()
        socket.events!!.message(event(0, 0, """"type":"call_started","companyId":"apple-support","goalLabel":"applecare"""", id = "call-2"))
        socket.events!!.message(event(1, 1, """"type":"menu_heard","text":"Voice assistant","confidence":0.9""", id = "call-2"))
        runCurrent()
        assertEquals(listOf(NodeKind.Start, NodeKind.Prompt), live.state.value.mapView.nodes.map { it.kind })
    }

    @Test
    fun `stops Listen in the moment the user joins or takes over`() = runTest {
        val socket = FakeSocket()
        val live = session(socket)
        live.begin("call-1", "Apple Support")
        socket.events!!.opened()
        runCurrent()
        socket.events!!.message(event(0, 1_000, """"type":"call_started","companyId":"apple-support","goalLabel":"applecare""""))
        runCurrent()
        live.listen(true)
        assertTrue(live.listening.value)
        socket.events!!.message(event(1, 2_000, """"type":"user_took_over""""))
        runCurrent()
        assertFalse(live.listening.value)
        val last = Json.parseToJsonElement(socket.sent.last()).jsonObject
        assertEquals("listen", last["type"]!!.jsonPrimitive.content)
        assertEquals("false", last["on"]!!.jsonPrimitive.content)
    }
}

class LivePathViewTest {
    private fun delivered(seq: Int, body: CallEventBody) = site.hammerlimbo.onhold.core.DeliveredEvent("c", seq, seq.toLong(), body, null)

    @Test
    fun `draws the call own path from menu and key to voice assistant, queue and person`() {
        val path = LivePathView()
        path.after(delivered(0, CallEventBody.MenuHeard("To continue in English, press 1.", 0.8)))
        path.after(delivered(1, CallEventBody.KeyPressed("1", "English")))
        path.after(delivered(2, CallEventBody.MenuHeard("Voice assistant", 0.9)))
        path.after(delivered(3, CallEventBody.SpeechSaid("A question about baggage")))
        path.after(delivered(4, CallEventBody.MenuHeard("Voice assistant", 0.9)))
        path.after(delivered(5, CallEventBody.OnHold))
        val view = path.after(delivered(6, CallEventBody.PersonDetected(0.95)))!!
        assertEquals(listOf(NodeKind.Start, NodeKind.Prompt, NodeKind.Prompt, NodeKind.Outcome, NodeKind.Outcome), view.nodes.map { it.kind })
        assertEquals(OutcomeKind.Person, view.nodes.last().outcome)
        assertEquals(listOf(true), view.nodes.filter { it.here }.map { it.here })
        assertEquals(site.hammerlimbo.onhold.core.MapViewAction.Key("1"), view.edges[1].action)
        assertEquals(site.hammerlimbo.onhold.core.MapViewAction.Speech("A question about baggage"), view.edges[2].action)
    }

    @Test
    fun `parses every protocol event type the socket can send`() {
        val types = listOf(
            """"type":"call_started","companyId":"a","goalLabel":"g"""",
            """"type":"call_answered"""",
            """"type":"menu_heard","text":"t","confidence":0.5""",
            """"type":"key_pressed","keys":"1#","reason":"r"""",
            """"type":"speech_said","text":"t"""",
            """"type":"transcript_line","text":"t","speaker":"agent"""",
            """"type":"on_hold"""",
            """"type":"person_detected","confidence":1""",
            """"type":"join_window_opened","seconds":30""",
            """"type":"user_joined"""",
            """"type":"user_took_over"""",
            """"type":"handed_back"""",
            """"type":"call_ended","status":"cut_off"""",
            """"type":"summary","text":"s"""",
        )
        for ((i, body) in types.withIndex()) {
            val obj = Json.parseToJsonElement(event(i, 1, body)).jsonObject
            assertTrue(body, LiveEvents.parse(obj) != null)
        }
        // An extra key, a bad key, a confidence out of range and a too-long window are refused.
        for (bad in listOf(
            """"type":"on_hold","extra":1""",
            """"type":"key_pressed","keys":"12a","reason":"r"""",
            """"type":"person_detected","confidence":1.5""",
            """"type":"join_window_opened","seconds":301""",
        )) {
            assertNull(bad, LiveEvents.parse(Json.parseToJsonElement(event(0, 1, bad)).jsonObject))
        }
    }
}
