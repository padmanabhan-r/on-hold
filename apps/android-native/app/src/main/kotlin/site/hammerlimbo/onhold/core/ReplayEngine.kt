// Plays the demo Recording on the phone with no server and no phone call: the
// Kotlin counterpart of apps/web/src/calls/replay-source.ts, with the parts of
// CallProvider.tsx that gate join and end and tick the clock. Pure Kotlin: the
// clock and the coroutine scope are injected, so tests run it in virtual time.
package site.hammerlimbo.onhold.core

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Whole milliseconds, read when each event is delivered and on each tick. */
fun interface Clock {
    fun millis(): Long
}

/**
 * Replays [recording], drawing each event with the exported [mapViews].
 *
 * Timing follows replay-source.ts. Every `main` entry gets its own timer of
 * `offsetMs` from [start], as `#schedule` does, so a late delivery never
 * delays the next one. `person_detected` opens the Join_Window, a 30 s timer
 * that chooses `missed` if no ending has been chosen by then. An ending waits
 * for the last `main` entry (`mainDone`), and its offsets count from the
 * moment it starts: the later of the moment it was chosen and the delivery of
 * the last `main` entry (`#chooseEnding`, `#deliverMain`, `#startEnding`).
 * Ending entries at offset 0 are delivered at once, inside the call that
 * started the ending, so a join after the last `main` entry delivers
 * `user_joined` before [join] returns.
 *
 * Timers are `delay`s in coroutines launched in [scope], under one [Job] per
 * call. [clock] must share a time base with that scope's `delay`: under
 * `runTest` that is `testScheduler.currentTime`; on the device a monotonic
 * clock. Ticking values are derived from [clock] at delivery and on each tick,
 * and [stateAt] derives them for any moment without waiting.
 *
 * Not thread-safe: call it only from the thread [scope] dispatches to (the
 * main thread in the app, the test thread under `runTest`).
 *
 * @param tickMs how often [state] re-reads [clock] while the call is live, so
 * `holdSeconds` and `joinSecondsLeft` move between events. 250 ms as
 * CallProvider.tsx's `TICK_MS`. Null turns the ticker off; tests that use
 * [stateAt] can then run the engine in the test's own scope.
 */
class ReplayEngine(
    private val recording: Recording,
    private val mapViews: DemoMapViews,
    private val scope: CoroutineScope,
    private val clock: Clock,
    private val tickMs: Long? = TICK_MS,
) {
    constructor(assets: DemoAssets, scope: CoroutineScope, clock: Clock, tickMs: Long? = TICK_MS) :
        this(assets.recording, assets.mapViews, scope, clock, tickMs)

    init {
        require(recording.main.isNotEmpty()) { "The Recording has no main entries" }
        for (branch in RecordingBranch.entries) {
            require(recording.entries(branch).size == views(branch).size) {
                "${branch.name} has ${views(branch).size} Map_Views for ${recording.entries(branch).size} entries"
            }
        }
        require(tickMs == null || tickMs > 0) { "tickMs must be positive" }
    }

    /**
     * The drawing before the first event. The exported view after `main[0]`:
     * a Recording opens with call_started, which call-state.ts never draws
     * on, so that view is the start tree's (export-android-demo.ts, `rebuildView`).
     */
    private val startView: MapView = mapViews.main.first()

    private val _state = MutableStateFlow(CallScreenState.initial(startView))

    /** The call on screen. Updated on every delivered event, on [join] and on each tick. */
    val state: StateFlow<CallScreenState> = _state.asStateFlow()

    // Unbounded, so tryEmit never fails and no event is dropped for a slow collector.
    private val _events = MutableSharedFlow<DeliveredEvent>(extraBufferCapacity = Int.MAX_VALUE)

    /** Each event as it is delivered. Collect before [start] to see them all; [delivered] keeps them too. */
    val events: SharedFlow<DeliveredEvent> = _events.asSharedFlow()

    private var playback: Playback? = null
    private var callCount = 0

    /** Every event delivered so far on the current (or last) call, in order. */
    val delivered: List<DeliveredEvent> get() = playback?.delivered?.toList().orEmpty()

    /** The current (or last) call's ID, or null before the first [start]. */
    val callId: String? get() = playback?.callId

    /** A call has started and no `call_ended` has been delivered. */
    val isLive: Boolean get() = playback?.let { !it.ended } ?: false

    /** The call on screen as it would be at [now], with nothing else delivered. */
    fun stateAt(now: Long): CallScreenState =
        playback?.progress?.screenAt(now) ?: CallScreenState.initial(startView)

    /**
     * Starts the Recording again from its first `main` entry and returns the
     * call's ID, or returns null and changes nothing while a call is live
     * (replay-source.ts `start` rejects; CallProvider returns `ok: false`).
     * A summary still due from the last call is dropped.
     *
     * The web also checks the requested company and can pick a Return_Recording;
     * this app has one Recording, so a return call replays it (Req 3.7), drawn
     * from the same exported views.
     */
    fun start(): String? {
        val previous = playback
        if (previous != null && !previous.ended) return null
        if (previous != null) finish(previous)

        callCount += 1
        val now = clock.millis()
        val next = Playback(
            callId = "replay-${now.toString(36)}-$callCount",
            scope = scope,
            progress = CallProgress.start(startView),
        )
        playback = next
        _state.value = next.progress.screenAt(now)
        recording.main.forEachIndexed { index, entry ->
            after(next, entry.offsetMs) { deliverMain(next, entry, index) }
        }
        if (tickMs != null) startTicker(next, tickMs)
        return next.callId
    }

    /**
     * Asks to join. Counts once, while a person is waiting and time is left in
     * the Join_Window (call-state.ts `join_requested`), then chooses `joined`
     * if no ending has been chosen yet (replay-source.ts `join`). Returns
     * whether the join counted.
     *
     * The web checks time left against the last tick (up to 250 ms old); here
     * it is read from [clock] at the tap. A join at 30 s or later is too late,
     * as is any join once the window's timer has chosen `missed`.
     */
    fun join(): Boolean {
        val current = playback ?: return false
        val now = clock.millis()
        val progress = current.progress
        val left = progress.joinSecondsLeft(now)
        if (progress.status != CallStatus.PersonAnswered || progress.joinRequested || left == null || left <= 0) {
            return false
        }
        current.progress = progress.copy(joinRequested = true)
        _state.value = current.progress.screenAt(now)
        if (current.personDelivered && current.ending == null) chooseEnding(current, RecordingBranch.Joined)
        return true
    }

    /**
     * Stops the Recording and delivers one `call_ended` with status `ended` at
     * once, whatever was pending: main entries, the Join_Window, or an ending
     * chosen or part played (replay-source.ts `end`). Does nothing once a
     * `call_ended` has been delivered, so a summary still due after the
     * Recording's own `call_ended` is not cut off.
     */
    fun end() {
        val current = playback ?: return
        if (current.ended) return
        finish(current)
        emit(current, CallEventBody.CallEnded(FinalCallStatus.Ended), position = null)
    }

    private fun deliverMain(current: Playback, entry: RecordingEntry, index: Int) {
        emit(current, entry.event, RecordingPosition(RecordingBranch.Main, index))
        if (entry.event is CallEventBody.PersonDetected && !current.personDelivered) {
            current.personDelivered = true
            after(current, JOIN_WINDOW_MS) {
                if (current.ending == null) chooseEnding(current, RecordingBranch.Missed)
            }
        }
        if (index == recording.main.lastIndex) {
            current.mainDone = true
            if (current.ending != null) startEnding(current)
        }
    }

    private fun chooseEnding(current: Playback, ending: RecordingBranch) {
        current.ending = ending
        if (current.mainDone) startEnding(current)
    }

    private fun startEnding(current: Playback) {
        val ending = current.ending ?: return
        if (current.endingStarted) return
        current.endingStarted = true
        val entries = recording.entries(ending)
        val deliver = { index: Int ->
            emit(current, entries[index].event, RecordingPosition(ending, index))
            if (index == entries.lastIndex) finish(current)
        }
        val later = entries.indexOfFirst { it.offsetMs > 0 }
        val now = if (later == -1) entries.size else later
        for (index in 0 until now) deliver(index)
        for (index in now until entries.size) after(current, entries[index].offsetMs) { deliver(index) }
    }

    private fun startTicker(current: Playback, period: Long) {
        current.scope.launch {
            // CallProvider ticks only while the call is live.
            while (!current.ended) {
                delay(period)
                if (current.ended) break
                _state.value = current.progress.screenAt(clock.millis())
            }
        }
    }

    // A timer: replay-source.ts `#after`. Cancelled with the call's Job, and a
    // no-op once the call has finished.
    private fun after(current: Playback, ms: Long, run: () -> Unit) {
        current.scope.launch {
            delay(ms)
            if (!current.finished) run()
        }
    }

    // Nothing more will be delivered: the last ending entry is out, or the call
    // was stopped. Cancelling the Job also stops the ticker and any timer left.
    private fun finish(current: Playback) {
        current.finished = true
        current.job.cancel()
    }

    private fun emit(current: Playback, body: CallEventBody, position: RecordingPosition?) {
        val now = clock.millis()
        val event = DeliveredEvent(current.callId, current.nextSeq, now, body, position)
        current.nextSeq += 1
        if (body is CallEventBody.CallEnded) current.ended = true
        current.delivered += event
        val view = position?.let { views(it.branch)[it.index] }
        current.progress = current.progress.after(event, view)
        _state.value = current.progress.screenAt(now)
        _events.tryEmit(event)
    }

    private fun views(branch: RecordingBranch): List<MapView> = when (branch) {
        RecordingBranch.Main -> mapViews.main
        RecordingBranch.Joined -> mapViews.joined
        RecordingBranch.Missed -> mapViews.missed
    }

    /**
     * One call being played: replay-source.ts `Playback`. Its timers run in
     * [scope], a child of the engine's scope under the call's own [job], so
     * cancelling [job] stops them all and leaves the engine's scope running.
     */
    private class Playback(val callId: String, scope: CoroutineScope, var progress: CallProgress) {
        val job: Job = Job(scope.coroutineContext[Job])
        val scope: CoroutineScope = CoroutineScope(scope.coroutineContext + job)
        val delivered = mutableListOf<DeliveredEvent>()
        var nextSeq = 0
        var mainDone = false // the last main entry has been delivered
        var personDelivered = false
        var ending: RecordingBranch? = null // chosen ending; it starts once mainDone is true
        var endingStarted = false
        var ended = false // a call_ended has been delivered
        var finished = false // nothing more will be delivered
    }

    companion object {
        /** CallProvider.tsx `TICK_MS`. */
        const val TICK_MS = 250L
        const val JOIN_WINDOW_MS = DEMO_JOIN_WINDOW_SECONDS * 1000L
    }
}
