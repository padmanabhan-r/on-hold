package site.hammerlimbo.onhold.ui.start

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.loadBundledAssets
import site.hammerlimbo.onhold.map.MapScene
import site.hammerlimbo.onhold.map.MapSignal
import site.hammerlimbo.onhold.map.RingMode

class PreviewScriptTest {
    private val assets = loadBundledAssets()
    private val script = PreviewScript.from(assets.recording, assets.mapViews.main)

    @Test
    fun playsTheWebPreviewsSevenStepsFromTheRecording() {
        assertEquals(listOf(0, 3, 4, 6, 7, 9, 13), PreviewScript.stepIndices(assets.recording))
        assertEquals(listOf(0L, 1_400L, 3_000L, 4_600L, 6_200L, 7_800L, 14_800L), script.beats.map { it.atMs })
        assertEquals(
            listOf(
                CallStatus.Dialling,
                CallStatus.InMenu,
                CallStatus.InMenu,
                CallStatus.InMenu,
                CallStatus.InMenu,
                CallStatus.OnHold,
                CallStatus.PersonAnswered,
            ),
            script.beats.map { it.status },
        )
        assertEquals(listOf(null, null, "2", null, "1", null, null), script.beats.map { it.pendingKey })
        assertEquals(listOf("2", "1"), script.pathKeys)
    }

    @Test
    fun aVisitRunsThreeTimesThenRests() {
        var playback = PreviewPlayback.visit(script)
        assertEquals(PreviewPlayback(0, 1_400, 1_400, resting = false), playback)
        assertEquals(1, script.beatAt(playback.timeMs))
        playback = playback.advance(PreviewScript.RUN_MS - 1_400)
        assertEquals(PreviewPlayback(1, 0, 0, resting = false), playback)
        playback = playback.advance(PreviewScript.RUN_MS + 500)
        assertEquals(PreviewPlayback(2, 500, 0, resting = false), playback)
        playback = playback.advance(PreviewScript.RUN_MS)
        assertTrue(playback.resting)
        assertEquals(playback, playback.advance(10_000))
        assertEquals(script.finished, script.sceneAt(playback))
        // One long gap (a slow frame) still lands in the right place, and never past the rest.
        assertTrue(PreviewPlayback.visit(script).advance(10 * PreviewScript.RUN_MS).resting)
        assertEquals(PreviewPlayback(0, 0, 0, resting = false), PreviewPlayback.replay())
    }

    @Test
    fun theFirstRunOpensOnTheMainMenuDrawingItselfIn() {
        val opening = script.sceneAt(PreviewPlayback.visit(script))
        assertEquals(MapSignal.Menu, opening.signal)
        // Everything on screen at the opening appears at the opening, so it still draws itself in.
        for (key in MapScene.partKeys(opening.geometry)) assertEquals(key, 1_400L, opening.appearedAt[key])
        // On later runs the map dials from the start.
        val later = script.sceneAt(PreviewPlayback(1, 0, 0, resting = false))
        assertEquals(MapSignal.Dialling, later.signal)
        val start = later.geometry.nodes.single().id
        assertEquals(0L, later.appearedAt[MapScene.nodeKey(start)])
    }

    @Test
    fun eachStepCarriesItsSignalRingAndKeyPress() {
        val scenes = script.beats.map { script.sceneAt(PreviewPlayback(1, it.atMs, 0, resting = false)) }
        assertEquals(
            listOf(RingMode.Steady, RingMode.Steady, RingMode.Steady, RingMode.Steady, RingMode.Steady, RingMode.Chase, RingMode.Lit),
            scenes.map { it.ring },
        )
        val pressed2 = scenes[2]
        assertEquals("2", pressed2.pendingKey)
        assertEquals(3_000L, pressed2.keySince)
        assertTrue(pressed2.geometry.stubs.single { pressed2.isChosen(it) }.key == "2")
        // The answered moment's flash counts from the step a person answered.
        assertEquals(14_800L, scenes[6].statusSince)
        // In the menu since the first menu was heard, through both key presses.
        assertEquals(1_400L, scenes[4].statusSince)
        assertNull(scenes[3].keySince)
    }

    @Test
    fun theFinishedMapIsStillAndDoesNotGlow() {
        val finished = script.finished
        assertTrue(finished.still)
        assertFalse(finished.glow)
        assertEquals(MapSignal.Answered, finished.signal)
        assertEquals(RingMode.Lit, finished.ring)
        assertEquals(script.beats.last().geometry, finished.geometry)
        // The fitted bounds take in every step, so nothing moves within a run.
        for (beat in script.beats) assertEquals(script.bounds, script.bounds.union(beat.geometry.bounds))
    }
}
