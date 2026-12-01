// The call so far, reduced from delivered events: the Kotlin counterpart of
// reduceEvent, holdSeconds and joinSecondsLeft in apps/web/src/calls/call-state.ts.
// Pure: the clock only enters through the `now` passed to screenAt.
package site.hammerlimbo.onhold.core

/** One stretch on hold, as `HoldInterval` in call-state.ts. [to] is null while still on hold. */
internal data class Hold(val from: Long, val to: Long?)

internal data class CallProgress(
    val status: CallStatus?,
    val holds: List<Hold>,
    val transcript: TranscriptLine?,
    val userJoined: Boolean,
    val personAt: Long?,
    /** When the server opened the Join_Window and for how long (real calls); null in the sample. */
    val joinOpenedAt: Long? = null,
    val joinSeconds: Int = DEMO_JOIN_WINDOW_SECONDS,
    val joinRequested: Boolean,
    val summary: String?,
    val endedAs: FinalCallStatus?,
    val view: MapView,
    val pathSoFar: List<PathStep>,
    val lastEvent: DeliveredEvent?,
) {
    /**
     * The state after [event]. [view] is the exported Map_View at the event's
     * Recording position, or null to keep the current one.
     *
     * call-state.ts rebuilds the map only on menu_heard, on_hold and
     * person_detected (`updateMap`), and the exporter records `state.view`
     * after every entry, so taking the exported view at every position draws
     * the same map. The `call_ended` End sends has no position; call_ended
     * never touches the map in call-state.ts, so the view stays.
     */
    fun after(event: DeliveredEvent, view: MapView?): CallProgress {
        val body = event.event
        val nextStatus = statusAfter(body, status)
        var nextHolds = holds
        // A hold runs from on_hold to the next event that changes the status (call-state.ts, reduceEvent).
        if (nextStatus != status) {
            if (status == CallStatus.OnHold) nextHolds = nextHolds.map { if (it.to == null) it.copy(to = event.at) else it }
            if (nextStatus == CallStatus.OnHold) nextHolds = nextHolds + Hold(event.at, null)
        }
        val nextView = view ?: this.view
        return copy(
            status = nextStatus,
            holds = nextHolds,
            // Transcription stops when the user joins: the user_joined check reads the state before this event.
            // What On Hold says (speech_said) is a line of its own, from the assistant (call-state.ts).
            transcript = when {
                userJoined -> transcript
                body is CallEventBody.TranscriptLineHeard -> TranscriptLine(body.text, body.speaker)
                body is CallEventBody.SpeechSaid -> TranscriptLine(body.text, Speaker.Assistant)
                else -> transcript
            },
            userJoined = userJoined || body is CallEventBody.UserJoined,
            personAt = if (body is CallEventBody.PersonDetected && personAt == null) event.at else personAt,
            joinOpenedAt = if (body is CallEventBody.JoinWindowOpened) event.at else joinOpenedAt,
            joinSeconds = if (body is CallEventBody.JoinWindowOpened) body.seconds else joinSeconds,
            summary = if (body is CallEventBody.Summary) body.text else summary,
            endedAs = if (body is CallEventBody.CallEnded) body.status else endedAs,
            view = nextView,
            pathSoFar = if (nextView === this.view) pathSoFar else nextView.activePath(),
            lastEvent = event,
        )
    }

    /** Whole seconds on hold over the whole call, the open hold counted up to [now]. */
    fun holdSeconds(now: Long): Int {
        var total = 0L
        for (hold in holds) {
            val end = hold.to ?: now
            total += maxOf(0L, Math.floorDiv(end - hold.from, 1000L))
        }
        return total.toInt()
    }

    /** Seconds left in the Join_Window at [now], from 30 down to 0, or null before a person answered. */
    fun joinSecondsLeft(now: Long): Int? {
        // A real call counts from the server's join_window_opened (its one clock); the sample from the person.
        val at = joinOpenedAt ?: personAt ?: return null
        val elapsed = Math.floorDiv(now - at, 1000L)
        return (joinSeconds - elapsed).coerceIn(0L, joinSeconds.toLong()).toInt()
    }

    fun screenAt(now: Long): CallScreenState = CallScreenState(
        status = status,
        holdSeconds = holdSeconds(now),
        joinSecondsLeft = joinSecondsLeft(now),
        transcript = transcript,
        mapView = view,
        pathSoFar = pathSoFar,
        userJoined = userJoined,
        joinRequested = joinRequested,
        summary = summary,
        endedAs = endedAs,
        lastEvent = lastEvent,
    )

    companion object {
        /** As createCallState: nothing delivered, the start tree's view drawn. */
        fun start(startView: MapView): CallProgress = CallProgress(
            status = null,
            holds = emptyList(),
            transcript = null,
            userJoined = false,
            personAt = null,
            joinRequested = false,
            summary = null,
            endedAs = null,
            view = startView,
            pathSoFar = startView.activePath(),
            lastEvent = null,
        )

        /** call-state.ts `statusAfter`; other events leave the status as it was. */
        fun statusAfter(body: CallEventBody, current: CallStatus?): CallStatus? = when (body) {
            is CallEventBody.CallStarted -> CallStatus.Dialling
            CallEventBody.CallAnswered -> if (current == null || current == CallStatus.Dialling) CallStatus.Connected else current
            is CallEventBody.MenuHeard, is CallEventBody.KeyPressed -> CallStatus.InMenu
            CallEventBody.OnHold -> CallStatus.OnHold
            is CallEventBody.PersonDetected -> CallStatus.PersonAnswered
            CallEventBody.UserJoined -> CallStatus.Joined
            CallEventBody.UserTookOver -> CallStatus.TakenOver
            CallEventBody.HandedBack -> CallStatus.OnHold
            is CallEventBody.CallEnded -> when (body.status) {
                FinalCallStatus.Ended -> CallStatus.Ended
                FinalCallStatus.Missed -> CallStatus.Missed
                FinalCallStatus.CutOff -> CallStatus.CutOff
            }
            is CallEventBody.SpeechSaid, is CallEventBody.TranscriptLineHeard, is CallEventBody.Summary,
            is CallEventBody.JoinWindowOpened -> current
        }
    }
}
