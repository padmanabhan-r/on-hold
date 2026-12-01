// The one demo call of the app process: the ReplayEngine and the scope it runs
// in. It lives on the Application (OnHoldApplication), not in a ViewModel, so
// rotating or leaving the call screen never stops a call. Pure Kotlin, so tests
// build it with a TestScope and a virtual clock.
package site.hammerlimbo.onhold.call

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import site.hammerlimbo.onhold.core.CallScreenState
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.core.DemoAssets
import site.hammerlimbo.onhold.core.ReplayEngine
import site.hammerlimbo.onhold.map.LiveMapTracker

/**
 * Hosts one [ReplayEngine] for as long as [scope] lives: the process, in the
 * app. The call screen reads it through CallViewModel; the foreground service
 * of task 4.5 keeps the process running while a call is live and calls [end]
 * on its timeout, and saving on `call_ended` (task 5.4) collects [events].
 *
 * Same threading rule as the engine: call it only from the thread [scope]
 * dispatches to (the main thread in the app). [clock] must share that scope's
 * `delay` time base (see ReplayEngine).
 */
class CallSession(
    /** The Recording and its Map_Views, which the map canvas draws from. */
    val assets: DemoAssets,
    scope: CoroutineScope,
    private val clock: Clock,
    tickMs: Long? = ReplayEngine.TICK_MS,
) : CallHost {
    override val kind: CallKind = CallKind.Sample

    private val engine = ReplayEngine(assets, scope, clock, tickMs)

    /** The call on screen. */
    override val state: StateFlow<CallScreenState> = engine.state

    /** Each event as it is delivered. */
    override val events: SharedFlow<DeliveredEvent> = engine.events

    /** Every event delivered on the current (or last) call, in order. Changes only when [state] does. */
    override val delivered: List<DeliveredEvent> get() = engine.delivered

    /** Now on the clock every [DeliveredEvent.at] is read from, for drawing the map's motion. */
    override fun now(): Long = clock.millis()

    override fun newMapTracker(): LiveMapTracker = LiveMapTracker.of(assets)

    private val _liveCallId = MutableStateFlow<String?>(null)

    /** The live call's ID, or null when no call is live (none yet, or a `call_ended` was delivered). */
    override val liveCallId: StateFlow<String?> = _liveCallId.asStateFlow()

    init {
        // A call also ends on its own (the Recording's call_ended), so follow
        // the events as well as this class's own calls. Undispatched, so it is
        // subscribed before the first start().
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            engine.events.collect { syncLive() }
        }
    }

    /** Starts the demo call and returns its ID, or null while a call is already live. */
    fun start(): String? = engine.start().also { syncLive() }

    /** Asks to join the person who answered. Returns whether the join counted. */
    override fun join(): Boolean = engine.join().also { syncLive() }

    /** Ends the live call with one `call_ended{ended}`; does nothing when no call is live. */
    override fun end() {
        engine.end()
        syncLive()
    }

    private fun syncLive() {
        _liveCallId.value = if (engine.isLive) engine.callId else null
    }
}
