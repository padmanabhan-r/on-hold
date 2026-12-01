// What the call screens read and tap, for either kind of call: the sample
// (CallSession, a recording replayed on the phone) or a real call
// (LiveCallSession, followed over the App_Socket). ActiveCall says which one is
// on screen; one call at a time, as on the web.
package site.hammerlimbo.onhold.call

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import site.hammerlimbo.onhold.core.CallScreenState
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.map.LiveMapTracker

enum class CallKind { Sample, Real }

interface CallHost {
    val kind: CallKind

    /** The call on screen. */
    val state: StateFlow<CallScreenState>

    /** The live call's ID, or null when none is live. */
    val liveCallId: StateFlow<String?>

    /** Each event as it is delivered. */
    val events: SharedFlow<DeliveredEvent>

    /** Every event delivered on the current (or last) call, in order. */
    val delivered: List<DeliveredEvent>

    /** Now, on the clock the delivered events are timed by. */
    fun now(): Long

    /** Asks to join the person who answered; false when it can't count (a real call rings the phone). */
    fun join(): Boolean

    /** Ends the live call. */
    fun end()

    /** A map tracker for this kind of call. */
    fun newMapTracker(): LiveMapTracker
}

/** Which call is on screen: the sample until a real call starts, and back when the sample starts. */
class ActiveCall(initial: CallHost) {
    private val current = MutableStateFlow(initial)
    val host: StateFlow<CallHost> = current.asStateFlow()

    fun show(host: CallHost) {
        current.value = host
    }

    /** True while either call is live. */
    val anyLive: Boolean get() = current.value.liveCallId.value != null
}
