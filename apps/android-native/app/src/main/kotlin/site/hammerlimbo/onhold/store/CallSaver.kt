// Saves each demo call when it ends (Requirement 7.1): the menu it worked
// through, under its company, and a record of the call. It follows the app's
// CallSession, not a screen, so a call that ends with the app in the
// background (kept alive by CallService) is saved too. The end-of-call summary
// arrives just after call_ended and is written into the same record.
package site.hammerlimbo.onhold.store

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallScreenState
import site.hammerlimbo.onhold.core.DeliveredEvent

class CallSaver(
    /** Each event as it is delivered (CallSession.events). */
    private val events: Flow<DeliveredEvent>,
    /** The call on screen now (CallSession.state.value), read when the call ends. */
    private val screen: () -> CallScreenState,
    private val store: SavedStore,
    /** Wall-clock ms, for the dates the Saved screen shows. */
    private val wallClock: () -> Long,
) {
    /** Follows [events] in [scope] until it is cancelled. Subscribed before it returns, so no event is missed. */
    fun start(scope: CoroutineScope): Job = scope.launch(start = CoroutineStart.UNDISPATCHED) {
        var startedAt = wallClock()
        var saved: CallRecord? = null
        events.collect { delivered ->
            when (val body = delivered.event) {
                is CallEventBody.CallStarted -> {
                    startedAt = wallClock()
                    saved = null
                }
                is CallEventBody.CallEnded -> {
                    val state = screen()
                    val companyId = state.mapView.companyId
                    val record = CallRecord(
                        // The replay's call IDs restart with the process, so the start time keeps them apart.
                        id = "${delivered.callId}@$startedAt",
                        startedAt = startedAt,
                        companyId = companyId,
                        outcome = body.status,
                        holdSeconds = state.holdSeconds,
                        path = state.pathSoFar,
                        summary = state.summary,
                        joined = state.userJoined,
                        mapView = state.mapView,
                    )
                    saved = record
                    store.saveMenu(SavedMenu(companyId, state.mapView, wallClock()))
                    store.saveCall(record)
                }
                is CallEventBody.Summary -> {
                    val record = saved ?: return@collect
                    if (!record.id.startsWith("${delivered.callId}@")) return@collect
                    val updated = record.copy(summary = body.text)
                    saved = updated
                    store.saveCall(updated)
                }
                else -> Unit
            }
        }
    }
}
