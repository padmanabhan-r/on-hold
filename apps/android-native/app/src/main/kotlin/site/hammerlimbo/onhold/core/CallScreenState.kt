// The call on screen, the Kotlin counterpart of the fields LiveCallScreen reads
// from apps/web/src/calls/call-state.ts. The replay engine computes it; this
// file only holds the shape.
package site.hammerlimbo.onhold.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** The Call_Status, as `CallStatus` in call-state.ts. */
@Serializable
enum class CallStatus {
    @SerialName("dialling") Dialling,
    @SerialName("connected") Connected,
    @SerialName("in_menu") InMenu,
    @SerialName("on_hold") OnHold,
    @SerialName("person_answered") PersonAnswered,
    @SerialName("joined") Joined,
    @SerialName("taken_over") TakenOver,
    @SerialName("missed") Missed,
    @SerialName("ended") Ended,
    @SerialName("cut_off") CutOff,
}

@Serializable
data class TranscriptLine(val text: String, val speaker: Speaker)

/** Where a delivered event sits in the Recording. */
@Serializable
data class RecordingPosition(val branch: RecordingBranch, val index: Int)

/**
 * A Call_Event as the replay delivered it, as `CallEvent` in the protocol: the
 * body, the call it belongs to, its sequence number and the clock at delivery.
 * [position] is null only for the `call_ended` that End sends, which is not in
 * the Recording.
 */
@Serializable
data class DeliveredEvent(
    val callId: String,
    val seq: Int,
    val at: Long,
    val event: CallEventBody,
    val position: RecordingPosition?,
)

@Serializable
data class CallScreenState(
    /** Null until the first event that sets it, as in call-state.ts. */
    val status: CallStatus?,
    /** Whole seconds on hold over the whole call, the open hold counted up to now. */
    val holdSeconds: Int,
    /** Seconds left to join, from 30 down to 0, or null before a person answered. */
    val joinSecondsLeft: Int?,
    /** The latest line before the user joined; transcription stops when they join. */
    val transcript: TranscriptLine?,
    /** The exported Map_View for the branch and index of the last event delivered. */
    val mapView: MapView,
    /** "The path so far", read from [mapView]. */
    val pathSoFar: List<PathStep>,
    val userJoined: Boolean,
    val joinRequested: Boolean,
    val summary: String?,
    /** The status `call_ended` carried, or null while the call is live. */
    val endedAs: FinalCallStatus?,
    val lastEvent: DeliveredEvent?,
) {
    val ended: Boolean get() = endedAs != null

    companion object {
        /** Before the first event: nothing delivered, the start tree's view drawn. */
        fun initial(startView: MapView): CallScreenState = CallScreenState(
            status = null,
            holdSeconds = 0,
            joinSecondsLeft = null,
            transcript = null,
            mapView = startView,
            pathSoFar = startView.activePath(),
            userJoined = false,
            joinRequested = false,
            summary = null,
            endedAs = null,
            lastEvent = null,
        )
    }
}
