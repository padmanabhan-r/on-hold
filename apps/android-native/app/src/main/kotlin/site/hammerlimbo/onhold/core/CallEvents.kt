// Call_Event bodies, mirroring packages/protocol/src/events.ts. No field holds
// a phone number. Every type the protocol defines is modelled, including those
// the demo recording doesn't use (speech_said), so a later live connection can
// reuse them.
package site.hammerlimbo.onhold.core

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonClassDiscriminator

@Serializable
enum class Speaker {
    @SerialName("menu") Menu,
    @SerialName("assistant") Assistant,
    @SerialName("agent") Agent,
}

/** The status a `call_ended` event carries. */
@Serializable
enum class FinalCallStatus {
    @SerialName("ended") Ended,
    @SerialName("missed") Missed,
    @SerialName("cut_off") CutOff,
}

/**
 * The part of a Call_Event a Recording holds: everything but the call ID, the
 * time and the sequence number. The JSON tag is `type`, as in the protocol.
 *
 * An unknown `type` is a decoding error, not a skipped event: the bundled
 * assets come from our own exporter, so an unknown type means the protocol and
 * this app have drifted apart, and that must fail the asset test.
 */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
@JsonClassDiscriminator("type")
sealed interface CallEventBody {
    /** [goalLabel] is the department aimed for, for example `refunds`. */
    @Serializable
    @SerialName("call_started")
    data class CallStarted(val companyId: String, val goalLabel: String) : CallEventBody

    /** The company's line answered (the web's "Connected, listening to the menu"). */
    @Serializable
    @SerialName("call_answered")
    data object CallAnswered : CallEventBody

    @Serializable
    @SerialName("menu_heard")
    data class MenuHeard(val text: String, val confidence: Double) : CallEventBody

    /** [keys] are `0`–`9`, `*` and `#`; [reason] says why they were chosen. */
    @Serializable
    @SerialName("key_pressed")
    data class KeyPressed(val keys: String, val reason: String) : CallEventBody

    @Serializable
    @SerialName("speech_said")
    data class SpeechSaid(val text: String) : CallEventBody

    @Serializable
    @SerialName("transcript_line")
    data class TranscriptLineHeard(val text: String, val speaker: Speaker) : CallEventBody

    @Serializable
    @SerialName("on_hold")
    data object OnHold : CallEventBody

    @Serializable
    @SerialName("person_detected")
    data class PersonDetected(val confidence: Double) : CallEventBody

    /** The user was rung: the Join_Window runs [seconds] from now, on the server's one clock. */
    @Serializable
    @SerialName("join_window_opened")
    data class JoinWindowOpened(val seconds: Int) : CallEventBody

    @Serializable
    @SerialName("user_joined")
    data object UserJoined : CallEventBody

    /** The user took the line over during the menu or the hold; On Hold stopped listening. */
    @Serializable
    @SerialName("user_took_over")
    data object UserTookOver : CallEventBody

    /** The user handed the line back; On Hold listens again. */
    @Serializable
    @SerialName("handed_back")
    data object HandedBack : CallEventBody

    @Serializable
    @SerialName("call_ended")
    data class CallEnded(val status: FinalCallStatus) : CallEventBody

    @Serializable
    @SerialName("summary")
    data class Summary(val text: String) : CallEventBody
}
