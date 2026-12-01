// What the call screens read and tap: a thin view of the call on screen, the
// sample (CallSession) or a real call (LiveCallSession), as ActiveCall says.
// The sessions, not this ViewModel, own the calls, so leaving the screen
// leaves a call running.
package site.hammerlimbo.onhold.call

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.ExperimentalForInheritanceCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.FlowCollector
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flatMapLatest
import site.hammerlimbo.onhold.OnHoldApplication
import site.hammerlimbo.onhold.core.CallScreenState
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.live.LiveCallSession
import site.hammerlimbo.onhold.map.LiveMapTracker

@OptIn(ExperimentalCoroutinesApi::class)
class CallViewModel(
    private val sample: CallSession,
    private val active: ActiveCall = ActiveCall(sample),
) : ViewModel() {
    /** The call on screen. */
    val host: StateFlow<CallHost> = active.host

    /** The call on screen. Its value is always the active call's, at once (no collector in between). */
    val state: StateFlow<CallScreenState> = HostFlow(active) { it.state }

    /** The live call's ID, or null when no call is live. */
    val liveCallId: StateFlow<String?> = HostFlow(active) { it.liveCallId }

    /** Which kind of call is on screen. */
    val kind: CallKind get() = active.host.value.kind

    /** The real call, when one is on screen. */
    val real: LiveCallSession? get() = active.host.value as? LiveCallSession

    /** Every event delivered on the current (or last) call, in order; read it when [state] changes. */
    val delivered: List<DeliveredEvent> get() = active.host.value.delivered

    /** Now on the clock the delivered events are timed by. */
    fun now(): Long = active.host.value.now()

    /** A map tracker for the call on screen. */
    fun newMapTracker(): LiveMapTracker = active.host.value.newMapTracker()

    /** Starts the sample call (and puts it on screen); null while a call is already live. */
    fun start(): String? {
        if (active.anyLive) return null
        active.show(sample)
        return sample.start()
    }

    /** Asks to join; false outside the Join_Window, or when the phone rings instead. */
    fun join(): Boolean = active.host.value.join()

    /** Ends the live call. */
    fun end() = active.host.value.end()

    // No onCleared: ending the call when the screen goes away would cut it on
    // rotation or on leaving the app. Only End or the call itself ends it.

    /** A StateFlow that follows whichever call is active: the value read straight through, the collection switched with it. */
    @OptIn(ExperimentalForInheritanceCoroutinesApi::class)
    private class HostFlow<T>(private val active: ActiveCall, private val pick: (CallHost) -> StateFlow<T>) : StateFlow<T> {
        override val value: T get() = pick(active.host.value).value
        override val replayCache: List<T> get() = listOf(value)

        override suspend fun collect(collector: FlowCollector<T>): Nothing {
            active.host.flatMapLatest(pick).distinctUntilChanged().collect(collector)
            awaitCancellation()
        }
    }

    companion object {
        /** For `viewModel(factory = CallViewModel.Factory)`: the sessions from [OnHoldApplication]. */
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as OnHoldApplication
                CallViewModel(app.callSession, app.activeCall)
            }
        }

        /** A factory for a given session (tests, previews). */
        fun factory(session: CallSession): ViewModelProvider.Factory = viewModelFactory {
            initializer { CallViewModel(session) }
        }
    }
}
