package site.hammerlimbo.onhold.core

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.fail
import org.junit.Test
import kotlin.random.Random

/**
 * Property 4: An ending never starts before the last main entry.
 *
 * For any Recording and any join time, the first ending event is delivered no
 * earlier than the last `main` entry. The test checks the exact rule of
 * replay-source.ts (`#chooseEnding`, `#deliverMain`, `#startEnding`):
 * - The ending is chosen at a moment C: the counted tap on Join (`joined`), or
 *   30 000 ms after `person_detected` was delivered (`missed`).
 * - It starts at S = max(C, L), where L is the delivery of the last `main`
 *   entry, `startAt + main.last().offsetMs`.
 * - Ending entry i is delivered at S + its `offsetMs`, and every ending entry
 *   comes after the last `main` entry in delivery order, also when C = L.
 * A Recording with no `person_detected` (a cut-off call) plays no ending.
 *
 * A tap counts when its delay d after `person_detected` is under 30 000 ms, as
 * in Property 3. The join choices cover an early tap while main entries
 * remain, a tap at the same instant as the last main entry (before and after
 * the timers due then), late taps inside and past the Join_Window, and no tap.
 *
 * Seeded `kotlin.random.Random` cases (no property library, per the spec's
 * Notes): the bundled Recording at boundary delays, at random delays, and
 * stretched so its last main entries come after the Join_Window; and random
 * Recordings, most stretched the same way. A failing case is shrunk and
 * printed with its seed.
 *
 * **Validates: Requirements 3.5**
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ReplayEndingOrderPropertyTest {
    private val assets = loadBundledAssets()
    private val realViews = assets.mapViews.main

    /** One run: a Recording and how the test drives it. */
    private data class Case(
        val recording: Recording,
        val startAt: Long,
        val tickMs: Long?,
        // From the delivery of person_detected, or from the start request when
        // the Recording has none. Null means no tap on Join.
        val joinDelayMs: Long?,
        val tapBeforeDueTimers: Boolean, // tap before the timers due at that moment run
    )

    @Test
    fun theBundledRecordingAtBoundaryDelays() {
        val recording = assets.recording
        val gap = gapToLastMain(recording)
        val delays = listOf(null, 0L, 1L, gap / 2, gap - 1, gap, gap + 1, 29_999L, 30_000L, 30_001L, 45_000L)
        for (delay in delays) {
            for (tapFirst in listOf(false, true)) {
                for (tickMs in listOf(ReplayEngine.TICK_MS, null)) {
                    val case = Case(recording, startAt = 0L, tickMs, delay, tapFirst)
                    checkCase(case, "bundled Recording, d=$delay tapBeforeDueTimers=$tapFirst tickMs=$tickMs")
                }
            }
        }
    }

    @Test
    fun theBundledRecordingAtRandomDelays() {
        val random = Random(REAL_SEED)
        repeat(REAL_RUNS) {
            checkCase(randomRun(assets.recording, random), "bundled Recording, seed $REAL_SEED run $it")
        }
    }

    @Test
    fun theBundledRecordingStretchedPastTheJoinWindow() {
        val random = Random(STRETCHED_SEED)
        repeat(REAL_RUNS) {
            val recording = stretchAfterPerson(assets.recording, random)
            checkCase(randomRun(recording, random), "stretched bundled Recording, seed $STRETCHED_SEED run $it")
        }
    }

    @Test
    fun randomRecordingsAtRandomDelays() {
        for (i in 0 until RANDOM_CASES) {
            val seed = BASE_SEED + i
            checkCase(randomCase(Random(seed)), "seed $seed")
        }
    }

    private fun checkCase(case: Case, label: String) {
        val failure = failureOf(case) ?: return
        val (smallest, smallestFailure) = shrink(case, failure)
        fail(
            "Property 4 failed for $label: $failure\n" +
                "Shrunk case: $smallestFailure\n" +
                "  startAt=${smallest.startAt} tickMs=${smallest.tickMs} joinDelayMs=${smallest.joinDelayMs} " +
                "tapBeforeDueTimers=${smallest.tapBeforeDueTimers}\n" +
                smallest.recording.main.joinToString("\n") { "  main @${it.offsetMs}: ${it.event}" } + "\n" +
                smallest.recording.joined.joinToString("\n") { "  joined @${it.offsetMs}: ${it.event}" } + "\n" +
                smallest.recording.missed.joinToString("\n") { "  missed @${it.offsetMs}: ${it.event}" },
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
        val views = if (recording.main.size == assets.mapViews.main.size &&
            recording.joined.size == assets.mapViews.joined.size &&
            recording.missed.size == assets.mapViews.missed.size
        ) {
            assets.mapViews
        } else {
            demoMapViewsFor(recording, realViews)
        }
        val engine = ReplayEngine(recording, views, backgroundScope, Clock { testScheduler.currentTime }, case.tickMs)

        advanceTo(case.startAt)
        engine.start() ?: return "start() refused a fresh engine"
        val startAt = testScheduler.currentTime
        val lastMainAt = startAt + recording.main.last().offsetMs
        val delay = case.joinDelayMs
        val settleAt = lastMainAt + ReplayEngine.JOIN_WINDOW_MS + maxEndingOffset(recording) + 60_000

        val personIndex = recording.main.indexOfFirst { it.event is CallEventBody.PersonDetected }
        if (personIndex == -1) {
            // No person answers, so no ending may be chosen, whatever the tap.
            if (delay != null) {
                if (tap(engine, startAt + delay, delay > 0 && case.tapBeforeDueTimers)) {
                    return "join() at ${startAt + delay} counted on a call with no person"
                }
            }
            advanceTo(maxOf(settleAt, startAt + (delay ?: 0L) + 60_000))
            val endings = engine.delivered.filter { it.position?.branch != RecordingBranch.Main && it.position != null }
            if (endings.isNotEmpty()) return "a call with no person delivered ending entries ${endings.map { it.position }}"
            return null
        }

        val personAt = startAt + recording.main[personIndex].offsetMs
        var joinCounted: Boolean? = null
        if (delay != null) joinCounted = tap(engine, personAt + delay, delay > 0 && case.tapBeforeDueTimers)
        advanceTo(maxOf(settleAt, personAt + (delay ?: 0L) + maxEndingOffset(recording) + 60_000))

        val person = engine.delivered.firstOrNull { it.event is CallEventBody.PersonDetected }
            ?: return "person_detected was never delivered"
        if (person.at != personAt) return "person_detected delivered at ${person.at}, expected $personAt"

        // The ending and the moment it is chosen.
        val joins = delay != null && delay < ReplayEngine.JOIN_WINDOW_MS
        if (joinCounted != null && joinCounted != joins) {
            return "join() at d=$delay returned $joinCounted, expected $joins"
        }
        val ending = if (joins) RecordingBranch.Joined else RecordingBranch.Missed
        val chosenAt = if (joins) personAt + delay else personAt + ReplayEngine.JOIN_WINDOW_MS
        val endingStart = maxOf(chosenAt, lastMainAt)

        val delivered = engine.delivered
        val lastMainPosition = delivered.indexOfFirst {
            it.position == RecordingPosition(RecordingBranch.Main, recording.main.lastIndex)
        }
        if (lastMainPosition == -1) return "the last main entry was never delivered"
        if (delivered[lastMainPosition].at != lastMainAt) {
            return "the last main entry was delivered at ${delivered[lastMainPosition].at}, expected $lastMainAt"
        }

        val endingEvents = delivered.withIndex().filter {
            val branch = it.value.position?.branch
            branch == RecordingBranch.Joined || branch == RecordingBranch.Missed
        }
        val branches = endingEvents.map { it.value.position!!.branch }.distinct()
        if (branches != listOf(ending)) {
            return "d=$delay: expected only ${ending.name} to play, but delivered ${endingEvents.map { it.value.position }}"
        }
        val entries = recording.entries(ending)
        val indices = endingEvents.map { it.value.position!!.index }
        if (indices != entries.indices.toList()) {
            return "d=$delay: ${ending.name} delivered $indices, expected each of ${entries.indices.toList()} once in order"
        }
        for ((positionInDelivered, event) in endingEvents) {
            val i = event.position!!.index
            if (positionInDelivered < lastMainPosition) {
                return "d=$delay: ${ending.name}[$i] was delivered as event $positionInDelivered, before the last " +
                    "main entry (event $lastMainPosition)"
            }
            val expectedAt = endingStart + entries[i].offsetMs
            if (event.at != expectedAt) {
                return "d=$delay: ${ending.name}[$i] delivered at ${event.at}, expected $expectedAt = " +
                    "max(chosen $chosenAt, last main $lastMainAt) + offset ${entries[i].offsetMs}"
            }
        }
        return null
    }

    /**
     * Taps Join at [tapAt]: before the timers due at that moment run when
     * [beforeDueTimers], else after them. Returns what [ReplayEngine.join] returned.
     */
    private fun TestScope.tap(engine: ReplayEngine, tapAt: Long, beforeDueTimers: Boolean): Boolean {
        if (beforeDueTimers && tapAt > testScheduler.currentTime) {
            // advanceTimeBy stops short of the tasks due at tapAt.
            advanceTimeBy(tapAt - testScheduler.currentTime)
            val counted = engine.join()
            runCurrent()
            return counted
        }
        advanceTo(tapAt)
        return engine.join()
    }

    // Greedy shrink: drop one main entry at a time (keeping call_started first
    // and the first person_detected), then try without the ticker, from time 0,
    // and with the tap after the due timers. The join delay is kept: it decides
    // the ending and when it is chosen.
    private fun shrink(case: Case, failure: String): Pair<Case, String> {
        var current = case
        var currentFailure = failure
        var changed = true
        while (changed) {
            changed = false
            val main = current.recording.main
            val personIndex = main.indexOfFirst { it.event is CallEventBody.PersonDetected }
            val candidates = buildList {
                for (i in main.indices.reversed()) {
                    if (i == 0 || i == personIndex) continue
                    val fewer = main.filterIndexed { index, _ -> index != i }
                    add(current.copy(recording = current.recording.copy(main = fewer)))
                }
                if (current.tickMs != null) add(current.copy(tickMs = null))
                if (current.startAt != 0L) add(current.copy(startAt = 0L))
                if (current.tapBeforeDueTimers) add(current.copy(tapBeforeDueTimers = false))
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
        val recording = when (random.nextInt(10)) {
            0 -> randomRecording(random, CallShape.CutOff)
            else -> {
                val shape = if (random.nextBoolean()) CallShape.HoldThenPerson else CallShape.PersonFromMenu
                val generated = randomRecording(random, shape)
                // Most cases push main entries past person_detected, so the tap or
                // the Join_Window often comes before the last main entry.
                if (random.nextInt(4) == 0) generated else stretchAfterPerson(generated, random)
            }
        }
        return randomRun(recording, random)
    }

    private fun randomRun(recording: Recording, random: Random) = Case(
        recording = recording,
        startAt = if (random.nextInt(4) == 0) 0L else random.nextLong(0, 100_000),
        tickMs = if (random.nextBoolean()) ReplayEngine.TICK_MS else null,
        joinDelayMs = randomDelay(random, gapToLastMain(recording)),
        tapBeforeDueTimers = random.nextBoolean(),
    )

    /**
     * A join choice, as a delay after person_detected. [gap] is the time from
     * person_detected to the last main entry.
     */
    private fun randomDelay(random: Random, gap: Long): Long? = when (random.nextInt(6)) {
        0 -> null // no tap: the Join_Window chooses missed
        1 -> if (gap > 0) random.nextLong(0, minOf(gap, ReplayEngine.JOIN_WINDOW_MS)) else 0L // early, main entries remain
        2 -> gap // the same instant as the last main entry
        3 -> random.nextLong(gap, gap + 40_000) // late, inside or past the Join_Window
        4 -> listOf(0L, 1L, 29_999L, 30_000L, 30_001L, gap - 1, gap + 1).filter { it >= 0 }.let { it[random.nextInt(it.size)] }
        else -> random.nextLong(0, 90_000)
    }

    /** From person_detected to the last main entry, or from the start when no person answers. */
    private fun gapToLastMain(recording: Recording): Long {
        val person = recording.main.firstOrNull { it.event is CallEventBody.PersonDetected }?.offsetMs ?: 0L
        return recording.main.last().offsetMs - person
    }

    private companion object {
        const val BASE_SEED = 20_260_400L
        const val RANDOM_CASES = 300
        const val REAL_SEED = 20_260_401L
        const val STRETCHED_SEED = 20_260_402L
        const val REAL_RUNS = 40
    }
}
