// What the call screens read and tap. A thin view of the app's CallSession: the
// session, not this ViewModel, owns the call, so clearing the ViewModel (leaving
// the screen) leaves the call running.
package site.hammerlimbo.onhold.call

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.flow.StateFlow
import site.hammerlimbo.onhold.OnHoldApplication
import site.hammerlimbo.onhold.core.CallScreenState
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.core.DemoAssets

class CallViewModel(private val session: CallSession) : ViewModel() {
    /** The call on screen. */
    val state: StateFlow<CallScreenState> = session.state

    /** The live call's ID, or null when no call is live. */
    val liveCallId: StateFlow<String?> = session.liveCallId

    /** Every event delivered on the current (or last) call, in order; read it when [state] changes. */
    val delivered: List<DeliveredEvent> get() = session.delivered

    /** The Recording and its Map_Views. */
    val assets: DemoAssets get() = session.assets

    /** Now on the clock the delivered events are timed by. */
    fun now(): Long = session.now()

    /** Starts the demo call; null while a call is already live. */
    fun start(): String? = session.start()

    /** Asks to join; false outside the Join_Window. */
    fun join(): Boolean = session.join()

    /** Ends the live call. */
    fun end() = session.end()

    // No onCleared: ending the call when the screen goes away would cut the
    // replay on rotation or on leaving the app. Only End or the Recording ends it.

    companion object {
        /** For `viewModel(factory = CallViewModel.Factory)`: the session from [OnHoldApplication]. */
        val Factory: ViewModelProvider.Factory = viewModelFactory {
            initializer { CallViewModel((this[APPLICATION_KEY] as OnHoldApplication).callSession) }
        }

        /** A factory for a given session (tests, previews). */
        fun factory(session: CallSession): ViewModelProvider.Factory = viewModelFactory {
            initializer { CallViewModel(session) }
        }
    }
}
