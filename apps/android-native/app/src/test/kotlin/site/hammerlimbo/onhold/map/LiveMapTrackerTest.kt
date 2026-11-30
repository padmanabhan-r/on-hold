package site.hammerlimbo.onhold.map

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.RecordingBranch
import site.hammerlimbo.onhold.core.RecordingPosition
import site.hammerlimbo.onhold.core.loadBundledAssets

/**
 * The live map's scene, derived from delivered events of the bundled
 * Recording, timed at their offsets: call_started 0, main menu 2 000, key 2 at
 * 3 500, billing menu 6 000, key 1 at 7 500, on_hold 14 000, person 50 000.
 *
 * **Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 8.3**
 */
class LiveMapTrackerTest {
    private val assets = loadBundledAssets()
    private val main = assets.recording.main

    private fun delivered(callId: String = "call-1", base: Long = 0, branch: RecordingBranch = RecordingBranch.Main, from: Long = 0) =
        assets.recording.let { recording ->
            val entries = when (branch) {
                RecordingBranch.Main -> recording.main
                RecordingBranch.Joined -> recording.joined
                RecordingBranch.Missed -> recording.missed
            }
            entries.mapIndexed { index, entry ->
                DeliveredEvent(callId, index, base + from + entry.offsetMs, entry.event, RecordingPosition(branch, index))
            }
        }

    private val mainEvents = delivered()
    private val lastMainAt = main.last().offsetMs

    private fun upTo(ms: Long) = mainEvents.filter { it.at <= ms }

    private fun frameAt(ms: Long): LiveMapFrame = LiveMapTracker.of(assets).update(upTo(ms))

    @Test
    fun beforeAnyEventNothingAnimates() {
        val frame = LiveMapTracker.of(assets).update(emptyList())
        assertNull(frame.status)
        assertTrue(frame.scene.appearedAt.isEmpty())
        assertEquals(MapSignal.Dialling, frame.scene.signal)
    }

    @Test
    fun dialingLightsCallStartAtTheFirstEvent() {
        val frame = frameAt(0)
        assertEquals(CallStatus.Dialling, frame.status)
        assertEquals(MapSignal.Dialling, frame.scene.signal)
        assertEquals(0L, frame.scene.statusSince)
        val start = frame.scene.geometry.nodes.single()
        assertEquals(0L, frame.scene.appearedAt[MapScene.nodeKey(start.id)])
    }

    @Test
    fun aKeyPressLightsItsOptionUntilTheNextMenu() {
        val pressed = frameAt(3_500).scene
        assertEquals(MapSignal.Menu, pressed.signal)
        assertEquals("2", pressed.pendingKey)
        assertEquals(3_500L, pressed.keySince)
        assertEquals("2", pressed.geometry.stubs.single { pressed.isChosen(it) }.key)
        val next = frameAt(6_000).scene
        assertNull(next.pendingKey)
        assertNull(next.keySince)
        // In the menu since the first menu was heard, through the key press.
        assertEquals(2_000L, next.statusSince)
    }

    @Test
    fun eachPartAppearsOnceAtItsEventAndNoDrawnNodeMoves() {
        val tracker = LiveMapTracker.of(assets)
        var cells = emptyMap<String, Cell>()
        var appeared = emptyMap<String, Long>()
        for (count in 1..mainEvents.size) {
            val scene = tracker.update(mainEvents.take(count)).scene
            for (node in scene.geometry.nodes) cells[node.id]?.let { assertEquals("node ${node.id} moved", it, node.cell) }
            // A part's first time never changes once set.
            for ((key, at) in appeared) scene.appearedAt[key]?.let { assertEquals(key, at, it) }
            for (key in MapScene.partKeys(scene.geometry)) assertTrue(key, scene.appearedAt.getValue(key) <= mainEvents[count - 1].at)
            cells = scene.geometry.cells
            appeared = scene.appearedAt
        }
        val mainMenu = frameAt(lastMainAt).scene.geometry.nodes.first { it.name == "Main menu" }
        assertEquals(2_000L, appeared[MapScene.nodeKey(mainMenu.id)])
    }

    @Test
    fun feedingEventsOneByOneEqualsFeedingThemAtOnce() {
        val stepped = LiveMapTracker.of(assets)
        for (count in 1..mainEvents.size) stepped.update(mainEvents.take(count))
        val stepwise = stepped.update(mainEvents)
        val whole = LiveMapTracker.of(assets).update(mainEvents)
        assertEquals(whole, stepwise)
        // Nothing new delivered: the same frame back, so a tick redraws nothing.
        assertSame(stepwise, stepped.update(mainEvents))
    }

    @Test
    fun holdThenPersonAnsweredSetTheSignalAndRing() {
        val hold = frameAt(14_000).scene
        assertEquals(MapSignal.Hold, hold.signal)
        assertEquals(RingMode.Chase, hold.ring)
        assertEquals(14_000L, hold.statusSince)
        assertNull(hold.pendingKey)
        val person = frameAt(50_000).scene
        assertEquals(MapSignal.Answered, person.signal)
        assertEquals(RingMode.Lit, person.ring)
        assertEquals(50_000L, person.statusSince)
        val here = person.here!!
        assertEquals(50_000L, person.appearedAt[MapScene.nodeKey(here.id)])
    }

    @Test
    fun theCallEndingSettlesTheMap() {
        val joined = delivered(branch = RecordingBranch.Joined, from = lastMainAt).map { it.copy(seq = it.seq + mainEvents.size) }
        val frame = LiveMapTracker.of(assets).update(mainEvents + joined)
        assertEquals(CallStatus.Ended, frame.status)
        assertTrue(frame.ended)
        assertEquals(MapSignal.Still, frame.scene.signal)
        assertEquals(RingMode.Off, frame.scene.ring)
        assertEquals(joined.last().at, frame.lastEventAt)
    }

    @Test
    fun endMidCallKeepsTheMapAndStopsTheSignal() {
        val events = upTo(20_000)
        val before = LiveMapTracker.of(assets).update(events)
        val ended = DeliveredEvent("call-1", events.size, 21_000, CallEventBody.CallEnded(FinalCallStatus.Ended), position = null)
        val after = LiveMapTracker.of(assets).update(events + ended)
        assertEquals(before.scene.geometry, after.scene.geometry)
        assertEquals(MapSignal.Still, after.scene.signal)
        assertEquals(RingMode.Off, after.scene.ring)
    }

    @Test
    fun aNewCallStartsAfresh() {
        val tracker = LiveMapTracker.of(assets)
        tracker.update(mainEvents)
        val again = tracker.update(delivered(callId = "call-2", base = 100_000).filter { it.at <= 100_000 })
        assertEquals(CallStatus.Dialling, again.status)
        assertEquals(1, again.scene.geometry.nodes.size)
        assertEquals(100_000L, again.scene.appearedAt.values.single())
    }

    @Test
    fun everyPartHasALabelInTreeOrder() {
        val hold = frameAt(14_000)
        val geometry = hold.scene.geometry
        assertEquals(geometry.nodes.size + geometry.stubs.size, hold.labels.size)
        assertEquals((geometry.nodes.map { it.id } + geometry.stubs.map { it.id }).toSet(), hold.labels.map { it.id }.toSet())
        val texts = hold.labels.map { it.text }
        assertEquals("Call start", texts[0])
        assertEquals("Main menu, heard", texts[1])
        // Under the main menu, left to right: option 1 not taken, then 2 taken with its own menu under it.
        assertTrue(texts[2], texts[2].startsWith("Option 1: ") && texts[2].endsWith(", not taken"))
        assertEquals("Pressed 2: Billing and refunds, heard", texts[3])
        assertTrue(texts.any { it.startsWith("Pressed 1: ") && it.endsWith(", on hold") })

        val pressed = frameAt(3_500).labels.map { it.text }
        assertTrue(pressed.toString(), pressed.any { it.startsWith("Option 2: ") && it.endsWith(", pressed") })
        assertTrue(pressed.toString(), pressed.contains("Main menu, heard, pressed 2"))

        val person = frameAt(50_000).labels.map { it.text }
        assertTrue(person.toString(), person.any { it.contains("Person answered, simulated agent") })
    }
}
