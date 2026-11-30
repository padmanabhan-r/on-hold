package site.hammerlimbo.onhold.core

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.fail
import org.junit.Test
import kotlin.random.Random

/**
 * Property 2: Main entries are delivered at their offsets.
 *
 * For any Recording and any `n`, under virtual time the `n`-th `main` entry is
 * delivered at a time equal to its `offsetMs` measured from the start request:
 * in Recording order, exactly once, on both [ReplayEngine.delivered] and
 * [ReplayEngine.events].
 *
 * Seeded `kotlin.random.Random` cases (no property library, per the spec's
 * Notes): the bundled Recording plus random ones with non-decreasing offsets,
 * equal offsets and offset 0, in the shapes a demo call takes (a person
 * answers after hold, a person answers straight from the menu, or the call is
 * cut off). Each case also varies the start time, the ticker, and whether and
 * when the user taps Join, none of which may move a `main` delivery. A failing
 * case is shrunk by dropping entries and printed with its seed.
 *
 * **Validates: Requirements 3.1**
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ReplayDeliveryPropertyTest {
    private val assets = loadBundledAssets()
    private val realViews = assets.mapViews.main

    /** One run: a Recording and how the test drives it. */
    private data class Case(
        val recording: Recording,
        val startAt: Long,
        val tickMs: Long?,
        val joinAfterMs: Long?, // from the start request; null means no tap on Join
    )

    @Test
    fun theBundledRecordingIsDeliveredAtItsOffsets() {
        val random = Random(REAL_SEED)
        repeat(REAL_RUNS) {
            val case = Case(
                recording = assets.recording,
                startAt = random.nextLong(0, 120_000),
                tickMs = if (random.nextBoolean()) ReplayEngine.TICK_MS else null,
                joinAfterMs = if (random.nextBoolean()) random.nextLong(0, 90_000) else null,
            )
            checkCase(case, "bundled Recording, seed $REAL_SEED run $it")
        }
    }

    @Test
    fun randomRecordingsAreDeliveredAtTheirOffsets() {
        for (i in 0 until RANDOM_CASES) {
            val seed = BASE_SEED + i
            checkCase(randomCase(Random(seed)), "seed $seed")
        }
    }

    private fun checkCase(case: Case, label: String) {
        val failure = failureOf(case) ?: return
        val (smallest, smallestFailure) = shrink(case, failure)
        fail(
            "Property 2 failed for $label: $failure\n" +
                "Shrunk case: $smallestFailure\n" +
                "  startAt=${smallest.startAt} tickMs=${smallest.tickMs} joinAfterMs=${smallest.joinAfterMs}\n" +
                smallest.recording.main.joinToString("\n") { "  main @${it.offsetMs}: ${it.event}" },
        )
    }

    /** Runs [case] in its own virtual time and returns why the property failed, or null. */
    private fun failureOf(case: Case): String? {
        var failure: String? = null
        runTest {
            failure = runCase(case)
        }
        return failure
    }

    private fun TestScope.runCase(case: Case): String? {
        val recording = case.recording
        val views = demoMapViewsFor(recording, realViews)
        val engine = ReplayEngine(recording, views, backgroundScope, Clock { testScheduler.currentTime }, case.tickMs)

        val seen = mutableListOf<DeliveredEvent>()
        backgroundScope.launch { engine.events.collect { seen += it } }
        runCurrent()

        advanceTo(case.startAt)
        val callId = engine.start() ?: return "start() refused a fresh engine"
        val startAt = testScheduler.currentTime

        val lastOffset = recording.main.last().offsetMs
        val joinAt = case.joinAfterMs?.let { startAt + it }
        if (joinAt != null) {
            advanceTo(joinAt)
            engine.join()
        }
        // Past the last main entry, the Join_Window and the longest ending.
        advanceTo(maxOf(startAt + lastOffset, joinAt ?: 0L) + ReplayEngine.JOIN_WINDOW_MS + 60_000 + maxEndingOffset(recording))

        mainDeliveryFailure(recording, startAt, callId, engine.delivered, "delivered")?.let { return it }
        mainDeliveryFailure(recording, startAt, callId, seen, "events")?.let { return it }
        return null
    }

    private fun mainDeliveryFailure(
        recording: Recording,
        startAt: Long,
        callId: String,
        delivered: List<DeliveredEvent>,
        source: String,
    ): String? {
        val main = delivered.filter { it.position?.branch == RecordingBranch.Main }
        val indices = main.map { it.position!!.index }
        if (indices != recording.main.indices.toList()) {
            return "$source: main indices $indices, expected each of 0..${recording.main.lastIndex} once in order"
        }
        for ((n, event) in main.withIndex()) {
            val entry = recording.main[n]
            val expectedAt = startAt + entry.offsetMs
            if (event.at != expectedAt) {
                return "$source: main[$n] delivered at ${event.at}, expected $expectedAt (start $startAt + offset ${entry.offsetMs})"
            }
            if (event.event != entry.event) return "$source: main[$n] carried ${event.event}, expected ${entry.event}"
            if (event.callId != callId) return "$source: main[$n] carried call ${event.callId}, expected $callId"
        }
        return null
    }

    // Greedy shrink: drop one main entry at a time (keeping call_started first
    // and at least one entry), then try without the ticker and the join, keeping
    // any smaller case that still fails.
    private fun shrink(case: Case, failure: String): Pair<Case, String> {
        var current = case
        var currentFailure = failure
        var changed = true
        while (changed) {
            changed = false
            val candidates = buildList {
                for (i in current.recording.main.indices.reversed()) {
                    if (i == 0 || current.recording.main.size <= 1) continue
                    val main = current.recording.main.filterIndexed { index, _ -> index != i }
                    add(current.copy(recording = current.recording.copy(main = main)))
                }
                if (current.tickMs != null) add(current.copy(tickMs = null))
                if (current.joinAfterMs != null) add(current.copy(joinAfterMs = null))
                if (current.startAt != 0L) add(current.copy(startAt = 0L))
            }
            for (candidate in candidates) {
                val candidateFailure = failureOf(candidate) ?: continue
                current = candidate
                currentFailure = candidateFailure
                changed = true
                break
            }
        }
        return current to currentFailure
    }

    private fun randomCase(random: Random): Case {
        val recording = randomRecording(random)
        val lastOffset = recording.main.last().offsetMs
        return Case(
            recording = recording,
            startAt = if (random.nextInt(4) == 0) 0L else random.nextLong(0, 100_000),
            tickMs = if (random.nextBoolean()) ReplayEngine.TICK_MS else null,
            joinAfterMs = if (random.nextBoolean()) random.nextLong(0, lastOffset + 40_000) else null,
        )
    }

    private companion object {
        const val BASE_SEED = 20_260_200L
        const val RANDOM_CASES = 200
        const val REAL_SEED = 20_260_201L
        const val REAL_RUNS = 20
    }
}
