package site.hammerlimbo.onhold.core

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import kotlin.random.Random

/**
 * Property 5: End terminates the call.
 *
 * For any live moment at which `end()` is called, the engine delivers exactly
 * one `call_ended` with status `ended` and nothing afterward.
 *
 * "Live" follows replay-source.ts `end`: the call is live until a `call_ended`
 * has been delivered, and `end()` does nothing after that, so the summary the
 * Recording delivers after its own `call_ended` still arrives. The test checks
 * that exact rule against a reference run of the same case with no `end()`,
 * driven identically up to the first `end()`. Let n be the number of events
 * the reference had delivered at that point and E the moment of the call:
 * - If those n events hold no `call_ended`, the call's events are exactly the
 *   reference's first n, then one `call_ended{ended}` with no Recording
 *   position, seq n, at E, and nothing more: no main or ending entry, no
 *   summary, no later `end()` or Join changes anything, `isLive` is false, and
 *   the screen state stays as it was right after End (the ticker stops, the
 *   hold is closed).
 * - Otherwise every `end()` delivers nothing, and the call's events are the
 *   reference's in full.
 * The events flow carries the same events as `delivered`. Then a `start()`,
 * at once or later, gives a fresh call: a new ID, an empty state, the `main`
 * entries at their offsets from the new start, and no leftover event from the
 * old call.
 *
 * Seeded `kotlin.random.Random` cases (no property library, per the spec's
 * Notes): the bundled Recording at, just before and just after every moment an
 * entry or timer is due, each before and after the timers due then run, with
 * no join, a join before the last main entry and a join after it; repeated
 * calls to End; seeded random moments on the bundled Recording; and random
 * Recordings (cut-off calls and person-answered calls, some stretched past the
 * Join_Window), ended before call_started, in the menu, on hold, inside the
 * Join_Window, while an ending plays, at a due moment, after a recorded
 * `call_ended`, or anywhere. A failing case is shrunk and printed with its seed.
 *
 * **Validates: Requirements 3.6**
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ReplayEndPropertyTest {
    private val assets = loadBundledAssets()
    private val realViews = assets.mapViews.main

    // How many runs ended a live call and how many called end() after a
    // recorded call_ended, so a test can show it reached both sides of the rule.
    private var stoppedRuns = 0
    private var lateRuns = 0
    private var lastRunStopped = false

    private fun assertBothSides(label: String) {
        println("$label: ${stoppedRuns + lateRuns} cases, $stoppedRuns ended a live call, $lateRuns ended after call_ended")
        assertTrue("$label: no case ended a live call", stoppedRuns > 0)
        assertTrue("$label: no case called end() after a recorded call_ended", lateRuns > 0)
    }

    /** An action [atMs] after the start request, made before or after the timers due at that moment run. */
    private data class Act(val atMs: Long, val beforeDueTimers: Boolean)

    /** One run: a Recording and how the test drives it. */
    private data class Case(
        val recording: Recording,
        val startAt: Long,
        val tickMs: Long?,
        val join: Act?, // a tap on Join, no later than the first end
        val ends: List<Act>, // at least one, in time order
        val joinAfterEnd: Boolean, // tap Join right after the first end
        // From the last end to the restart, when End stopped the call; null
        // (and always when End did nothing) restarts once everything has settled.
        val restartDelayMs: Long?,
    )

    /** The same case with no end(): what had been delivered at each end, and everything. */
    private class Reference(val callId: String, val joinCounted: Boolean?, val countsAtEnds: List<Int>, val events: List<DeliveredEvent>)

    @Test
    fun theBundledRecordingAtEveryDueMoment() {
        val recording = assets.recording
        val personAt = recording.main.first { it.event is CallEventBody.PersonDetected }.offsetMs
        // No join, a join before the last main entry (51 s), and one after it.
        val joins = listOf(null, Act(personAt + 500, false), Act(personAt + 5_000, false))
        var count = 0
        for (join in joins) {
            val timeline = Timeline(recording, join?.atMs)
            val moments = (timeline.due + listOf(5_000L, 20_000L, 40_000L, 200_000L))
                .flatMap { listOf(it - 1, it, it + 1) }
                .filter { it >= 0 }
                .distinct()
                .sorted()
            for (moment in moments) {
                for (before in listOf(true, false)) {
                    val case = Case(
                        recording = recording,
                        startAt = 0L,
                        tickMs = if (count % 2 == 0) ReplayEngine.TICK_MS else null,
                        join = join?.takeIf { it.atMs <= moment },
                        ends = listOf(Act(moment, before)),
                        joinAfterEnd = true,
                        restartDelayMs = listOf(0L, 1_000L, null)[count % 3],
                    )
                    count += 1
                    checkCase(case, "bundled Recording, join=${case.join} end at $moment beforeDueTimers=$before")
                }
            }
        }
        assertBothSides("every due moment")
    }

    @Test
    fun theBundledRecordingWithRepeatedEnds() {
        val recording = assets.recording
        val moments = listOf(0L, 14_000L, 50_000L, 51_000L, 55_000L, 61_000L, 61_250L, 84_000L)
        val repeats = listOf(
            { t: Long -> listOf(Act(t, true), Act(t, true), Act(t, false)) },
            { t: Long -> listOf(Act(t, false), Act(t + 1, true), Act(t + 60_000, false)) },
            { t: Long -> listOf(Act(t, true), Act(t + 250, false)) },
        )
        for (moment in moments) {
            for ((r, repeat) in repeats.withIndex()) {
                for (join in listOf(null, Act(55_000L, false))) {
                    val case = Case(
                        recording = recording,
                        startAt = 1_234L,
                        tickMs = ReplayEngine.TICK_MS,
                        join = join?.takeIf { it.atMs <= moment },
                        ends = repeat(moment),
                        joinAfterEnd = r != 1,
                        restartDelayMs = if (r == 0) 0L else null,
                    )
                    checkCase(case, "bundled Recording, join=${case.join} ends ${case.ends}")
                }
            }
        }
        assertBothSides("repeated ends")
    }

    @Test
    fun theBundledRecordingAtRandomMoments() {
        val random = Random(REAL_SEED)
        repeat(REAL_RUNS) {
            checkCase(randomRun(assets.recording, random), "bundled Recording, seed $REAL_SEED run $it")
        }
        assertBothSides("bundled Recording, seed $REAL_SEED")
    }

    @Test
    fun randomRecordingsAtRandomMoments() {
        for (i in 0 until RANDOM_CASES) {
            val seed = BASE_SEED + i
            checkCase(randomCase(Random(seed)), "seed $seed")
        }
        assertBothSides("random Recordings, seeds $BASE_SEED..${BASE_SEED + RANDOM_CASES - 1}")
    }

    private fun checkCase(case: Case, label: String) {
        val failure = failureOf(case)
        if (failure == null) {
            if (lastRunStopped) stoppedRuns += 1 else lateRuns += 1
            return
        }
        val (smallest, smallestFailure) = shrink(case, failure)
        fail(
            "Property 5 failed for $label: $failure\n" +
                "Shrunk case: $smallestFailure\n" +
                "  startAt=${smallest.startAt} tickMs=${smallest.tickMs} join=${smallest.join} ends=${smallest.ends} " +
                "joinAfterEnd=${smallest.joinAfterEnd} restartDelayMs=${smallest.restartDelayMs}\n" +
                smallest.recording.main.joinToString("\n") { "  main @${it.offsetMs}: ${it.event}" } + "\n" +
                smallest.recording.joined.joinToString("\n") { "  joined @${it.offsetMs}: ${it.event}" } + "\n" +
                smallest.recording.missed.joinToString("\n") { "  missed @${it.offsetMs}: ${it.event}" },
        )
    }

    /** Runs the reference and then [case], each in its own virtual time, and returns why the property failed, or null. */
    private fun failureOf(case: Case): String? {
        var reference: Reference? = null
        runTest { reference = reference(case) }
        var failure: String? = null
        runTest { failure = runCase(case, reference!!) }
        return failure
    }

    private fun TestScope.engineFor(case: Case): ReplayEngine {
        val recording = case.recording
        val views = if (recording.main.size == assets.mapViews.main.size &&
            recording.joined.size == assets.mapViews.joined.size &&
            recording.missed.size == assets.mapViews.missed.size
        ) {
            assets.mapViews
        } else {
            demoMapViewsFor(recording, realViews)
        }
        return ReplayEngine(recording, views, backgroundScope, Clock { testScheduler.currentTime }, case.tickMs)
    }

    /** Moves to [act]'s moment, leaving the timers due then unrun when it says so. */
    private fun TestScope.moveTo(startAt: Long, act: Act) {
        val at = startAt + act.atMs
        if (act.beforeDueTimers) {
            // advanceTimeBy stops short of the tasks due at `at`.
            if (at > testScheduler.currentTime) advanceTimeBy(at - testScheduler.currentTime)
        } else {
            advanceTo(at)
        }
    }

    private fun settleOffset(case: Case): Long =
        maxOf(case.ends.last().atMs, case.join?.atMs ?: 0L, case.recording.main.last().offsetMs) +
            ReplayEngine.JOIN_WINDOW_MS + maxEndingOffset(case.recording) + 60_000

    private fun TestScope.reference(case: Case): Reference {
        val engine = engineFor(case)
        advanceTo(case.startAt)
        val callId = engine.start()!!
        val startAt = testScheduler.currentTime
        val joinCounted = case.join?.let {
            moveTo(startAt, it)
            engine.join()
        }
        val counts = case.ends.map {
            moveTo(startAt, it)
            engine.delivered.size
        }
        advanceTo(startAt + settleOffset(case))
        return Reference(callId, joinCounted, counts, engine.delivered.toList())
    }

    private fun TestScope.runCase(case: Case, reference: Reference): String? {
        val engine = engineFor(case)
        val flow = mutableListOf<DeliveredEvent>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { engine.events.collect { flow += it } }

        advanceTo(case.startAt)
        val oldId = engine.start() ?: return "start() refused a fresh engine"
        if (oldId != reference.callId) return "call ID $oldId differs from the reference's ${reference.callId}"
        val startAt = testScheduler.currentTime
        val settleAt = startAt + settleOffset(case)

        case.join?.let {
            moveTo(startAt, it)
            val counted = engine.join()
            if (counted != reference.joinCounted) return "join() returned $counted, the reference ${reference.joinCounted}"
        }

        var effective = false
        var endedAt = 0L
        var stateAfterEnd: CallScreenState? = null
        for ((k, act) in case.ends.withIndex()) {
            moveTo(startAt, act)
            val now = testScheduler.currentTime
            val before = engine.delivered.size
            if (k == 0) {
                val n = reference.countsAtEnds[0]
                if (before != n) return "before the first end() at $now the call had $before events, the reference $n"
                effective = reference.events.take(n).none { it.event is CallEventBody.CallEnded }
                lastRunStopped = effective
            }
            engine.end()
            val after = engine.delivered.size
            if (k == 0 && effective) {
                if (after != before + 1) return "end() at $now on a live call delivered ${after - before} events, expected 1"
                val want = DeliveredEvent(oldId, before, now, CallEventBody.CallEnded(FinalCallStatus.Ended), null)
                if (engine.delivered.last() != want) return "end() at $now delivered ${engine.delivered.last()}, expected $want"
                if (engine.isLive) return "isLive is still true after end() at $now"
                val state = engine.state.value
                if (state.status != CallStatus.Ended || state.endedAs != FinalCallStatus.Ended || state.lastEvent != want) {
                    return "after end() at $now the state is status=${state.status} endedAs=${state.endedAs} " +
                        "lastEvent=${state.lastEvent}"
                }
                endedAt = now
                stateAfterEnd = state
            } else if (after != before) {
                return "end() number ${k + 1} at $now delivered ${after - before} events " +
                    "${engine.delivered.takeLast(after - before)}, expected none"
            }
            if (k == 0 && case.joinAfterEnd) {
                if (engine.join()) return "join() right after end() at $now counted"
                if (engine.delivered.size != after) return "join() right after end() at $now delivered an event"
            }
        }

        // The old call, up to the restart.
        val delay = case.restartDelayMs
        if (effective && delay != null) {
            if (delay > 0) advanceTo(testScheduler.currentTime + delay)
        } else {
            advanceTo(settleAt)
        }
        val oldEvents = engine.delivered.toList()
        if (effective) {
            val n = reference.countsAtEnds[0]
            val prefix = reference.events.take(n)
            val ended = DeliveredEvent(oldId, n, endedAt, CallEventBody.CallEnded(FinalCallStatus.Ended), null)
            if (oldEvents != prefix + ended) {
                return "after end() at $endedAt the call delivered ${oldEvents.drop(n)} after the reference's first " +
                    "$n events, expected only $ended (or its first $n events differ)"
            }
            prefix.firstOrNull { it.at > endedAt }?.let { return "the reference delivered $it before $endedAt" }
            reference.events.drop(n).firstOrNull { it.at < endedAt }?.let {
                return "the reference delivered $it before $endedAt, but end() came first"
            }
            if (engine.state.value != stateAfterEnd) {
                return "the state changed after end() at $endedAt: ${engine.state.value}, was $stateAfterEnd"
            }
            val later = engine.stateAt(testScheduler.currentTime + 3_600_000).holdSeconds
            if (later != stateAfterEnd.holdSeconds) {
                return "holdSeconds kept counting after end(): $later, was ${stateAfterEnd.holdSeconds}"
            }
            if (engine.isLive) return "isLive is true again after end()"
        } else if (oldEvents != reference.events) {
            return "end() after a recorded call_ended changed what the call delivered: $oldEvents, " +
                "reference ${reference.events}"
        }

        // A fresh call.
        val newId = engine.start() ?: return "start() after the call ended was refused"
        val restartAt = testScheduler.currentTime
        if (newId == oldId) return "the new call reused the old call's ID $oldId"
        if (engine.delivered.isNotEmpty()) return "the new call starts with events ${engine.delivered}"
        if (engine.state.value.status != null || engine.state.value.lastEvent != null) {
            return "the new call starts with state ${engine.state.value}"
        }
        advanceTo(maxOf(settleAt, restartAt + case.recording.main.last().offsetMs))

        val oldInFlow = flow.filter { it.callId == oldId }
        if (oldInFlow != oldEvents) {
            return "the events flow carried ${oldInFlow.drop(oldEvents.size)} for the old call beyond what it delivered " +
                "(or differs from it)"
        }
        flow.firstOrNull { it.callId != oldId && it.callId != newId }?.let { return "the flow carried a stray event $it" }
        val newInFlow = flow.filter { it.callId == newId }
        val firstNew = flow.indexOfFirst { it.callId == newId }
        if (firstNew != -1 && flow.drop(firstNew).any { it.callId == oldId }) {
            return "the old call delivered an event after the new call started"
        }
        if (newInFlow.any { it.position == null }) return "the new call delivered an End call_ended it was never sent"
        val newMain = newInFlow.filter { it.position?.branch == RecordingBranch.Main }
        val expectedMain = case.recording.main.mapIndexed { i, entry ->
            DeliveredEvent(newId, i, restartAt + entry.offsetMs, entry.event, RecordingPosition(RecordingBranch.Main, i))
        }
        if (newMain != expectedMain) return "the new call's main entries were $newMain, expected $expectedMain"
        return null
    }

    // Greedy shrink: drop one main entry at a time (keeping call_started first
    // and the first person_detected), drop extra ends, then try simpler
    // settings one at a time.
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
                for (i in current.ends.indices.reversed()) {
                    if (i == 0) continue
                    add(current.copy(ends = current.ends.filterIndexed { index, _ -> index != i }))
                }
                if (current.join != null) add(current.copy(join = null))
                if (current.joinAfterEnd) add(current.copy(joinAfterEnd = false))
                if (current.restartDelayMs != null) add(current.copy(restartDelayMs = null))
                if (current.tickMs != null) add(current.copy(tickMs = null))
                if (current.startAt != 0L) add(current.copy(startAt = 0L))
                if (current.ends.any { it.beforeDueTimers }) {
                    add(current.copy(ends = current.ends.map { it.copy(beforeDueTimers = false) }))
                }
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

    /**
     * When things are due in a Recording with no end(), as offsets from the
     * start, given a tap on Join at [joinAt] (Properties 2–4): used only to aim
     * the end() calls.
     */
    private class Timeline(recording: Recording, joinAt: Long?) {
        val personAt: Long? = recording.main.firstOrNull { it.event is CallEventBody.PersonDetected }?.offsetMs
        val holdAt: Long? = recording.main.firstOrNull { it.event == CallEventBody.OnHold }?.offsetMs
        val lastMainAt: Long = recording.main.last().offsetMs
        val joins = personAt != null && joinAt != null && joinAt >= personAt &&
            joinAt - personAt < ReplayEngine.JOIN_WINDOW_MS
        val ending: RecordingBranch? = when {
            personAt == null -> null
            joins -> RecordingBranch.Joined
            else -> RecordingBranch.Missed
        }
        val endingStart: Long? = personAt?.let {
            maxOf(if (joins) joinAt!! else it + ReplayEngine.JOIN_WINDOW_MS, lastMainAt)
        }
        val endingTimes: List<Long> = ending?.let { b -> recording.entries(b).map { endingStart!! + it.offsetMs } }.orEmpty()

        /** The recorded call_ended: the cut-off main entry, or the ending's. */
        val recordedEndAt: Long? = recording.main.firstOrNull { it.event is CallEventBody.CallEnded }?.offsetMs
            ?: ending?.let { b ->
                val i = recording.entries(b).indexOfFirst { it.event is CallEventBody.CallEnded }
                if (i == -1) null else endingTimes[i]
            }
        val due: List<Long> = (
            recording.main.map { it.offsetMs } + endingTimes + listOfNotNull(
                personAt?.plus(ReplayEngine.JOIN_WINDOW_MS),
                joinAt,
            )
            ).distinct().sorted()
    }

    private fun randomCase(random: Random): Case {
        var recording = randomRecording(random)
        if (recording.main.any { it.event is CallEventBody.PersonDetected } && random.nextInt(3) == 0) {
            recording = stretchAfterPerson(recording, random)
        }
        return randomRun(recording, random)
    }

    private fun randomRun(recording: Recording, random: Random): Case {
        val plain = Timeline(recording, null)
        val person = plain.personAt
        var join: Act? = person?.let {
            when (random.nextInt(4)) {
                0 -> null
                1 -> Act(it + random.nextLong(0, ReplayEngine.JOIN_WINDOW_MS), random.nextBoolean())
                2 -> Act(it + random.nextLong(ReplayEngine.JOIN_WINDOW_MS, 40_000), random.nextBoolean()) // too late
                else -> Act(it + random.nextLong(0, plain.lastMainAt - it + 1), random.nextBoolean()) // before the last main entry
            }
        }
        val horizon = plain.lastMainAt + ReplayEngine.JOIN_WINDOW_MS + maxEndingOffset(recording) + 5_000
        val kind = random.nextInt(8)
        if (kind == 4 && person != null && !Timeline(recording, join?.atMs).joins && random.nextBoolean()) {
            join = Act(person + random.nextLong(0, ReplayEngine.JOIN_WINDOW_MS), false)
        }
        val timeline = Timeline(recording, join?.atMs)
        val firstAt = when (kind) {
            0 -> 0L // before call_started is delivered
            1 -> random.nextLong(0, (timeline.holdAt ?: timeline.personAt ?: timeline.lastMainAt) + 1) // in the menu
            2 -> timeline.holdAt?.let { random.nextLong(it, (timeline.personAt ?: timeline.lastMainAt) + 1) } // on hold
            3 -> timeline.personAt?.let { it + random.nextLong(0, ReplayEngine.JOIN_WINDOW_MS + 1) } // Join_Window
            4 -> timeline.endingStart?.let { it + random.nextLong(0, maxEndingOffset(recording) + 1) } // an ending plays
            5 -> timeline.due[random.nextInt(timeline.due.size)] // as an entry or timer is due
            6 -> timeline.recordedEndAt?.let { // after the recorded call_ended
                it + when (random.nextInt(3)) {
                    0 -> 0L
                    1 -> random.nextLong(1, 5_001)
                    else -> random.nextLong(1, 60_000)
                }
            }
            else -> null
        } ?: random.nextLong(0, horizon)
        val first = Act(firstAt, if (kind == 0) true else random.nextBoolean())
        if (join != null && join.atMs > first.atMs) join = null

        val ends = mutableListOf(first)
        repeat(listOf(0, 0, 1, 2)[random.nextInt(4)]) {
            val step = when (random.nextInt(3)) {
                0 -> 0L
                1 -> random.nextLong(1, 3_000)
                else -> random.nextLong(1, 60_000)
            }
            ends += Act(ends.last().atMs + step, random.nextBoolean())
        }
        return Case(
            recording = recording,
            startAt = if (random.nextInt(4) == 0) 0L else random.nextLong(0, 100_000),
            tickMs = if (random.nextBoolean()) ReplayEngine.TICK_MS else null,
            join = join,
            ends = ends,
            joinAfterEnd = random.nextBoolean(),
            restartDelayMs = when (random.nextInt(4)) {
                0 -> 0L
                1 -> random.nextLong(1, 5_000)
                2 -> random.nextLong(5_000, 120_000)
                else -> null
            },
        )
    }

    private companion object {
        const val BASE_SEED = 20_260_500L
        const val RANDOM_CASES = 300
        const val REAL_SEED = 20_260_501L
        const val REAL_RUNS = 60
    }
}
