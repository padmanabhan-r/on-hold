// The start screen preview's script: the seven map-changing steps of the
// recording's main branch, at the same compressed times as the web preview
// (apps/web/src/components/MapPreview.tsx), each with its exported Map_View
// laid out once. Pure Kotlin: the composable only advances a clock through it.
package site.hammerlimbo.onhold.ui.start

import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallProgress
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.MapView
import site.hammerlimbo.onhold.core.Recording
import site.hammerlimbo.onhold.map.Cell
import site.hammerlimbo.onhold.map.MapGeometry
import site.hammerlimbo.onhold.map.MapLayout
import site.hammerlimbo.onhold.map.MapRect
import site.hammerlimbo.onhold.map.MapScene
import site.hammerlimbo.onhold.map.MapSignals
import kotlin.reflect.KClass

/** One step of the preview: the map and the call's status from [atMs] in a run. */
data class PreviewBeat(
    val atMs: Long,
    val status: CallStatus,
    val pendingKey: String?,
    val geometry: MapGeometry,
)

/**
 * Where the preview is: run [run] of [PreviewScript.RUNS], [timeMs] into it.
 * [fromMs] is where this run started playing: the first run of a visit opens
 * on the main menu already heard, so the first look never shows an empty map.
 * After the last run the preview rests on the finished map.
 */
data class PreviewPlayback(val run: Int, val timeMs: Long, val fromMs: Long, val resting: Boolean) {
    fun advance(deltaMs: Long): PreviewPlayback {
        if (resting || deltaMs <= 0) return this
        var t = timeMs + deltaMs
        var r = run
        var from = fromMs
        while (t >= PreviewScript.RUN_MS) {
            t -= PreviewScript.RUN_MS
            r += 1
            from = 0
            if (r >= PreviewScript.RUNS) return rest()
        }
        return PreviewPlayback(r, t, from, resting = false)
    }

    companion object {
        /** A new visit: three runs, the first opening on the main menu. */
        fun visit(script: PreviewScript) = PreviewPlayback(0, script.openingMs, script.openingMs, resting = false)

        /** "Play the preview again": three runs, dialling from the start. */
        fun replay() = PreviewPlayback(0, 0, 0, resting = false)

        fun rest() = PreviewPlayback(PreviewScript.RUNS - 1, PreviewScript.RUN_MS, 0, resting = true)
    }
}

class PreviewScript private constructor(
    val beats: List<PreviewBeat>,
    /** The finished map: every part drawn, the person answered, nothing moving or glowing. */
    val finished: MapScene,
    /** Every part of every step, so the map is fitted once and never moves within a run. */
    val bounds: MapRect,
    /** The keys pressed along the finished path, in order. */
    val pathKeys: List<String>,
) {
    /** Where a visit's first run opens: the main menu heard. */
    val openingMs: Long get() = beats.getOrNull(1)?.atMs ?: 0

    private val scenesFrom = HashMap<Long, List<MapScene>>()

    /** The step showing at [timeMs] into a run. */
    fun beatAt(timeMs: Long): Int {
        var index = 0
        for ((i, beat) in beats.withIndex()) if (beat.atMs <= timeMs) index = i
        return index
    }

    /** The scene to draw at [playback], with each part's first appearance on the run's own clock. */
    fun sceneAt(playback: PreviewPlayback): MapScene {
        if (playback.resting) return finished
        val scenes = scenesFrom.getOrPut(playback.fromMs) { buildScenes(playback.fromMs) }
        return scenes[beatAt(playback.timeMs)]
    }

    // A part appears at the first step that draws it, or when the run starts
    // if that step is already past: the opening parts still draw themselves in.
    private fun buildScenes(fromMs: Long): List<MapScene> {
        val appearedAt = HashMap<String, Long>()
        for (beat in beats) {
            for (key in MapScene.partKeys(beat.geometry)) appearedAt.putIfAbsent(key, maxOf(beat.atMs, fromMs))
        }
        return beats.mapIndexed { index, beat ->
            var since = index
            while (since > 0 && beats[since - 1].status == beat.status) since -= 1
            MapScene(
                geometry = beat.geometry,
                signal = MapSignals.signalFor(beat.status),
                ring = MapSignals.ringFor(beat.status),
                pendingKey = beat.pendingKey,
                statusSince = maxOf(beats[since].atMs, fromMs),
                keySince = if (beat.pendingKey != null) maxOf(beat.atMs, fromMs) else null,
                appearedAt = appearedAt,
                still = false,
            )
        }
    }

    companion object {
        /** The steps, in order, as the web preview's BEATS: each takes the next unused entry of its type. */
        val STEPS: List<Pair<KClass<out CallEventBody>, Long>> = listOf(
            CallEventBody.CallStarted::class to 0L,
            CallEventBody.MenuHeard::class to 1_400L,
            CallEventBody.KeyPressed::class to 3_000L,
            CallEventBody.MenuHeard::class to 4_600L,
            CallEventBody.KeyPressed::class to 6_200L,
            CallEventBody.OnHold::class to 7_800L,
            CallEventBody.PersonDetected::class to 14_800L,
        )

        /** One run: about 15 s of steps, then the finished map held until 20 s. */
        const val RUN_MS = 20_000L

        /** Runs per visit before the preview rests: nothing on the start screen loops forever. */
        const val RUNS = 3

        /** The recording's main entry for each step, as indices into [Recording.main]. */
        fun stepIndices(recording: Recording): List<Int> {
            val used = mutableSetOf<Int>()
            return STEPS.mapNotNull { (type, _) ->
                val index = recording.main.indices.firstOrNull { it !in used && type.isInstance(recording.main[it].event) }
                index?.also { used += it }
            }
        }

        /** The script for [recording], drawing [mainViews], the exported view after each main entry. */
        fun from(recording: Recording, mainViews: List<MapView>): PreviewScript {
            require(mainViews.size == recording.main.size) { "One map view per main entry" }
            val indices = stepIndices(recording)
            require(indices.size == STEPS.size) { "The recording lacks some of the preview's steps" }
            val beats = mutableListOf<PreviewBeat>()
            val heard = mutableListOf<CallEventBody>()
            var status: CallStatus? = null
            var cells: Map<String, Cell> = emptyMap()
            for ((step, index) in indices.withIndex()) {
                val atMs = STEPS[step].second
                val event = recording.main[index].event
                heard += event
                status = CallProgress.statusAfter(event, status)
                val geometry = MapLayout.layout(mainViews[index], cells)
                cells = geometry.cells
                beats += PreviewBeat(atMs, status ?: CallStatus.Dialling, MapSignals.pendingKey(heard), geometry)
            }
            val last = beats.last()
            var bounds = beats.first().geometry.bounds
            for (beat in beats) bounds = bounds.union(beat.geometry.bounds)
            val finished = MapScene(
                geometry = last.geometry,
                signal = MapSignals.signalFor(last.status),
                ring = MapSignals.ringFor(last.status),
                pendingKey = null,
                statusSince = 0,
                keySince = null,
                appearedAt = emptyMap(),
                still = true,
                glow = false,
            )
            return PreviewScript(beats, finished, bounds, MapScene.keysAlongPath(last.geometry))
        }
    }
}
