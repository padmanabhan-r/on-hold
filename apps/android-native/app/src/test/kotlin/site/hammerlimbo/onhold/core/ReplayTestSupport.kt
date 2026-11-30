// Shared by the ReplayEngine property tests: the bundled assets, the seeded
// random Recording generator and the virtual-time helpers.
package site.hammerlimbo.onhold.core

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import java.io.File
import kotlin.random.Random

internal const val TEST_COMPANY = "demo-helpline"

/** The exported assets, read from the source tree as the app bundles them. */
internal fun loadBundledAssets(): DemoAssets =
    DemoAssets.load { name -> File("src/main/assets", name).inputStream() }

/**
 * Moves virtual time to [ms] and runs everything due by then, including tasks
 * due at [ms]. `advanceUntilIdle` ignores backgroundScope timers, so tests
 * advance to explicit times.
 */
@OptIn(ExperimentalCoroutinesApi::class)
internal fun TestScope.advanceTo(ms: Long) {
    advanceTimeBy(ms - testScheduler.currentTime)
    runCurrent()
}

/**
 * Map_Views for a generated Recording, borrowed in turn from [realViews]. The
 * engine only looks them up by position, so any real view will do.
 */
internal fun viewsFor(entries: List<RecordingEntry>, realViews: List<MapView>): List<MapView> =
    entries.indices.map { realViews[it % realViews.size] }

internal fun demoMapViewsFor(recording: Recording, realViews: List<MapView>) = DemoMapViews(
    main = viewsFor(recording.main, realViews),
    joined = viewsFor(recording.joined, realViews),
    missed = viewsFor(recording.missed, realViews),
)

internal fun maxEndingOffset(recording: Recording): Long =
    (recording.joined + recording.missed).maxOfOrNull { it.offsetMs } ?: 0L

/** The three shapes a generated demo call takes. */
internal enum class CallShape { HoldThenPerson, PersonFromMenu, CutOff }

/**
 * A random Recording with non-decreasing offsets, equal offsets and offset 0:
 * call_started, up to three menu levels, then [shape] (drawn at random when
 * null). The draws are made in the same order either way, apart from the
 * shape's own draw, so a seed with `shape = null` always gives the same case.
 */
internal fun randomRecording(random: Random, shape: CallShape? = null): Recording {
    val events = mutableListOf<CallEventBody>(CallEventBody.CallStarted(TEST_COMPANY, "refunds"))
    repeat(random.nextInt(0, 4)) { level ->
        events += CallEventBody.MenuHeard("Menu $level. Press 1 or 2.", random.nextDouble(0.5, 1.0))
        if (random.nextBoolean()) events += CallEventBody.TranscriptLineHeard("Menu $level.", Speaker.Menu)
        events += CallEventBody.KeyPressed("${random.nextInt(0, 10)}", "Closest to the goal")
    }
    when (shape ?: CallShape.entries[random.nextInt(3)]) {
        CallShape.HoldThenPerson -> {
            events += CallEventBody.OnHold
            repeat(random.nextInt(0, 4)) { events += CallEventBody.TranscriptLineHeard("Please hold.", Speaker.Menu) }
            events += CallEventBody.PersonDetected(random.nextDouble(0.6, 1.0))
            repeat(random.nextInt(0, 3)) { events += CallEventBody.TranscriptLineHeard("Hello?", Speaker.Agent) }
        }
        CallShape.PersonFromMenu -> {
            events += CallEventBody.PersonDetected(random.nextDouble(0.6, 1.0))
            repeat(random.nextInt(0, 3)) { events += CallEventBody.TranscriptLineHeard("Hello?", Speaker.Agent) }
        }
        CallShape.CutOff -> {
            if (random.nextBoolean()) events += CallEventBody.OnHold
            events += CallEventBody.CallEnded(FinalCallStatus.CutOff)
        }
    }

    val allAtZero = random.nextInt(10) == 0
    var offset = when {
        allAtZero -> 0L
        random.nextInt(3) == 0 -> 0L
        else -> random.nextLong(0, 5_000)
    }
    val main = events.mapIndexed { index, event ->
        if (index > 0 && !allAtZero) offset += if (random.nextInt(4) == 0) 0L else random.nextLong(1, 10_000)
        RecordingEntry(offset, event)
    }
    return Recording(
        companyId = TEST_COMPANY,
        main = main,
        joined = randomEnding(
            random,
            listOf(
                CallEventBody.UserJoined,
                CallEventBody.CallEnded(FinalCallStatus.Ended),
                CallEventBody.Summary("Joined."),
            ),
        ),
        missed = randomEnding(
            random,
            listOf(
                CallEventBody.TranscriptLineHeard("Sorry, nobody joined.", Speaker.Assistant),
                CallEventBody.CallEnded(FinalCallStatus.Missed),
                CallEventBody.Summary("Missed."),
            ),
        ),
    )
}

/** [events] with offsets from 0, each step 0 to 5 s. */
internal fun randomEnding(random: Random, events: List<CallEventBody>): List<RecordingEntry> {
    var offset = 0L
    return events.mapIndexed { index, event ->
        if (index > 0) offset += random.nextLong(0, 5_000)
        RecordingEntry(offset, event)
    }
}

/**
 * Pushes the main entries after person_detected later by 20–45 s, so the
 * Join_Window can run out, or a join can come, before the last main entry.
 * Adds a closing agent line if person_detected was last. [recording] must
 * have a person_detected.
 */
internal fun stretchAfterPerson(recording: Recording, random: Random): Recording {
    val main = recording.main.toMutableList()
    val personIndex = main.indexOfFirst { it.event is CallEventBody.PersonDetected }
    require(personIndex != -1) { "stretchAfterPerson needs a person_detected" }
    if (personIndex == main.lastIndex) {
        main += RecordingEntry(main.last().offsetMs, CallEventBody.TranscriptLineHeard("Hello?", Speaker.Agent))
    }
    val from = random.nextInt(personIndex + 1, main.size)
    val gap = random.nextLong(20_000, 45_000)
    val stretched = main.mapIndexed { index, entry -> if (index >= from) entry.copy(offsetMs = entry.offsetMs + gap) else entry }
    return recording.copy(main = stretched)
}
