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
import site.hammerlimbo.onhold.core.FinalCallStatus

class CallSaver(
    /** Each event as it is delivered (CallSession.events). */
    private val events: Flow<DeliveredEvent>,
    /** The call on screen now (CallSession.state.value), read when the call ends. */
    private val screen: () -> CallScreenState,
    private val store: SavedStore,
    /** Wall-clock ms, for the dates the Saved screen shows. */
    private val wallClock: () -> Long,
    /** For a real call's session: the company's name. Null for the sample. */
    private val real: (() -> String?)? = null,
    /** For a real call's session: whether the user ended the call themselves. */
    private val userEnded: (() -> Boolean)? = null,
) {
    /** Follows [events] in [scope] until it is cancelled. Subscribed before it returns, so no event is missed. */
    fun start(scope: CoroutineScope): Job = scope.launch(start = CoroutineStart.UNDISPATCHED) {
        var startedAt = wallClock()
        var startedCompany: String? = null
        var saved: CallRecord? = null
        var answered = false
        events.collect { delivered ->
            when (val body = delivered.event) {
                is CallEventBody.CallStarted -> {
                    startedAt = wallClock()
                    startedCompany = body.companyId
                    saved = null
                    answered = false
                }
                is CallEventBody.PersonDetected -> answered = true
                is CallEventBody.CallEnded -> {
                    val state = screen()
                    // A real call's map is its own path; it is saved under the company the call went to.
                    val companyId = if (real != null) startedCompany ?: state.mapView.companyId else state.mapView.companyId
                    val mapView = state.mapView.copy(companyId = companyId)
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
                        mapView = mapView,
                        real = real != null,
                        companyName = real?.invoke(),
                        lengthSeconds = ((wallClock() - startedAt) / 1000L).toInt().coerceAtLeast(0),
                        answered = answered || state.userJoined,
                        // The sample's End sends the one call_ended with no Recording position (LiveWords.outcome);
                        // a real call's End is told by its session.
                        endedByYou = body.status == FinalCallStatus.Ended && !state.userJoined &&
                            (if (real == null) delivered.position == null else userEnded?.invoke() == true),
                    )
                    saved = record
                    store.saveMenu(SavedMenu(companyId, mapView, wallClock(), companyName = real?.invoke()))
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
