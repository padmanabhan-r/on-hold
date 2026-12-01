// The fixed words for each Call_Status, as apps/web/src/calls/status-text.ts,
// shown on screen and spoken in the same words.
package site.hammerlimbo.onhold.ui

import androidx.annotation.StringRes
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.core.CallStatus

/** The words for [status]; "Connecting" before the first event sets one. */
@StringRes
fun statusTextRes(status: CallStatus?): Int = when (status) {
    null -> R.string.status_connecting
    CallStatus.Dialling -> R.string.status_dialling
    CallStatus.Connected -> R.string.status_connected
    CallStatus.InMenu -> R.string.status_in_menu
    CallStatus.OnHold -> R.string.status_on_hold
    CallStatus.PersonAnswered -> R.string.status_person_answered
    CallStatus.Joined -> R.string.status_joined
    CallStatus.TakenOver -> R.string.status_taken_over
    CallStatus.Missed -> R.string.status_missed
    CallStatus.Ended -> R.string.status_ended
    CallStatus.CutOff -> R.string.status_cut_off
}
