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
 * Property 3: Join-window outcome.
 *
 * For any person-answered Recording and any join delay `d` after
 * `person_detected` was delivered: if `d` is within the Join_Window the engine
 * plays the `joined` ending, and otherwise it plays the `missed` ending.
 * Exactly one ending plays, in full.
 *
 * "Within" follows the web. call-state.ts `joinSecondsLeft` is
 * `30 - floor(d / 1000)`, and the `join_requested` reducer refuses a join when
 * that is 0, so a tap at d = 29 999 ms counts and one at d = 30 000 ms does not.
 * replay-source.ts's 30 000 ms timer chooses `missed` at that same moment. So:
 * d < 30 000 ms: [ReplayEngine.join] returns true and `joined` plays.
 * d >= 30 000 ms, or no tap: `missed` plays, and a tap returns false.
 *
 * Seeded `kotlin.random.Random` cases (no property library, per the spec's
 * Notes): the bundled Recording at the boundary delays 0, 1, 29 999, 30 000
 * and 30 001 ms plus seeded random delays, and random person-answered
 * Recordings, some with main entries running on past the Join_Window. A tap
 * at a moment when timers are also due is made both before and after they
 * run. A failing case is shrunk and printed with its seed.
 *
 * **Validates: Requirements 3.2, 3.3, 3.4**
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ReplayJoinWindowPropertyTest {
    private val assets = loadBundledAssets()
    private val realViews = assets.mapViews.main

    /** One run: a Recording and how the test drives it. */
    private data class Case(
        val recording: Recording,
        val startAt: Long,
        val tickMs: Long?,
        val joinDelayMs: Long?, // from the delivery of person_detected; null means no tap on Join
        val tapBeforeDueTimers: Boolean, // tap before the timers due at that moment run
    )

    @Test
    fun theBundledRecordingAtTheBoundaryDelays() {
        val delays = listOf<Long?>(null) + BOUNDARY_DELAYS
        for (delay in delays) {
            for (tapFirst in listOf(false, true)) {
                for (tickMs in listOf(ReplayEngine.TICK_MS, null)) {
                    val case = Case(assets.recording, startAt = 0L, tickMs, delay, tapFirst)
                    checkCase(case, "bundled Recording, d=$delay tapBeforeDueTimers=$tapFirst tickMs=$tickMs")
                }
            }
        }
    }

    @Test
    fun theBundledRecordingAtRandomDelays() {
        val random = Random(REAL_SEED)
        repeat(REAL_RUNS) {
            val case = Case(
                recording = assets.recording,
                startAt = random.nextLong(0, 120_000),
                tickMs = if (random.nextBoolean()) ReplayEngine.TICK_MS else null,
                joinDelayMs = randomDelay(random),
                tapBeforeDueTimers = random.nextBoolean(),
            )
            checkCase(case, "bundled Recording, seed $REAL_SEED run $it")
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
            "Property 3 failed for $label: $failure\n" +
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
        val engine = ReplayEngine(
            recording,
            demoMapViewsFor(recording, realViews),
            backgroundScope,
            Clock { testScheduler.currentTime },
            case.tickMs,
        )

        advanceTo(case.startAt)
        engine.start() ?: return "start() refused a fresh engine"
        val startAt = testScheduler.currentTime

        val personIndex = recording.main.indexOfFirst { it.event is CallEventBody.PersonDetected }
        if (personIndex == -1) return "the case has no person_detected"
        advanceTo(startAt + recording.main[personIndex].offsetMs)
        val person = engine.delivered.firstOrNull { it.event is CallEventBody.PersonDetected }
            ?: return "person_detected was not delivered at ${testScheduler.currentTime}"
        val personAt = person.at

        val delay = case.joinDelayMs
        var joinCounted: Boolean? = null
        if (delay != null) {
            val tapAt = personAt + delay
            if (delay > 0 && case.tapBeforeDueTimers) {
                // advanceTimeBy stops short of the tasks due at tapAt.
                advanceTimeBy(tapAt - testScheduler.currentTime)
                joinCounted = engine.join()
                runCurrent()
            } else {
                advanceTo(tapAt)
                joinCounted = engine.join()
            }
        }
        // Past the last main entry, the Join_Window, the tap and the longest ending.
        val lastMainAt = startAt + recording.main.last().offsetMs
        advanceTo(
            maxOf(lastMainAt, personAt + ReplayEngine.JOIN_WINDOW_MS, personAt + (delay ?: 0L)) +
                maxEndingOffset(recording) + 60_000,
        )

        val joins = delay != null && delay < ReplayEngine.JOIN_WINDOW_MS
        if (joinCounted != null && joinCounted != joins) {
            return "join() at d=$delay returned $joinCounted, expected $joins"
        }

        val joinedIndices = indices(engine, RecordingBranch.Joined)
        val missedIndices = indices(engine, RecordingBranch.Missed)
        val played = if (joins) RecordingBranch.Joined else RecordingBranch.Missed
        val playedIndices = if (joins) joinedIndices else missedIndices
        val otherIndices = if (joins) missedIndices else joinedIndices
        if (otherIndices.isNotEmpty()) {
            return "d=$delay: expected only ${played.name}, but the other ending delivered $otherIndices " +
                "(joined $joinedIndices, missed $missedIndices)"
        }
        val expected = recording.entries(played).indices.toList()
        if (playedIndices != expected) {
            return "d=$delay: ${played.name} delivered $playedIndices, expected each of $expected once in order"
        }
        if (!joins) {
            // The window ran in full: missed is chosen no earlier than 30 s after person_detected.
            val firstMissedAt = engine.delivered.first { it.position?.branch == RecordingBranch.Missed }.at
            if (firstMissedAt < personAt + ReplayEngine.JOIN_WINDOW_MS) {
                return "d=$delay: missed started at $firstMissedAt, before the Join_Window ended at " +
                    "${personAt + ReplayEngine.JOIN_WINDOW_MS}"
            }
        }
        return null
    }

    private fun indices(engine: ReplayEngine, branch: RecordingBranch): List<Int> =
        engine.delivered.filter { it.position?.branch == branch }.map { it.position!!.index }

    // Greedy shrink: drop one main entry at a time (keeping call_started first
    // and the first person_detected), then try without the ticker, from time 0,
    // and with the tap after the due timers. The join delay is kept: it decides
    // the expected ending.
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
        val shape = if (random.nextBoolean()) CallShape.HoldThenPerson else CallShape.PersonFromMenu
        var recording = randomRecording(random, shape)
        if (random.nextInt(3) == 0) recording = stretchAfterPerson(recording, random)
        return Case(
            recording = recording,
            startAt = if (random.nextInt(4) == 0) 0L else random.nextLong(0, 100_000),
            tickMs = if (random.nextBoolean()) ReplayEngine.TICK_MS else null,
            joinDelayMs = randomDelay(random),
            tapBeforeDueTimers = random.nextBoolean(),
        )
    }

    // A boundary delay, one close to 30 s, one anywhere up to 90 s, or no tap.
    private fun randomDelay(random: Random): Long? = when (random.nextInt(4)) {
        0 -> BOUNDARY_DELAYS[random.nextInt(BOUNDARY_DELAYS.size)]
        1 -> random.nextLong(29_000, 31_001)
        2 -> random.nextLong(0, 90_000)
        else -> null
    }

    private companion object {
        val BOUNDARY_DELAYS = listOf(0L, 1L, 29_999L, 30_000L, 30_001L)
        const val BASE_SEED = 20_260_300L
        const val RANDOM_CASES = 300
        const val REAL_SEED = 20_260_301L
        const val REAL_RUNS = 40
    }
}
