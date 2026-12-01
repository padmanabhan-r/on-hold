// The words on the live call screen that differ between the sample and a real
// call: the sample is a recording of a fictional company with a simulated
// agent and a simulated join; a real call is a real company, and the person
// joins by answering their phone. Honest labels either way (product.md).
package site.hammerlimbo.onhold.ui.live

import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.res.stringResource
import site.hammerlimbo.onhold.R

data class CallCopy(
    val company: String,
    /** The Fictional tag beside the company (the sample only). */
    val fictional: Boolean,
    /** The line under the company, or null. */
    val note: String?,
    val mapLabel: String,
    /** The honest line under the summary, or null. */
    val endedNote: String?,
    val joinNote: String,
    /** A real call joins by answering the phone the server rings: no Join button. */
    val phoneRing: Boolean,
    val footJoined: String,
    val footJoinedNote: String,
    /** A real call's link to the server dropped and is coming back. */
    val reconnecting: Boolean = false,
    /** The recorded sample: no line is opened, so nothing may claim a conversation. */
    val sample: Boolean = false,
    /** The band's line while the call works (with notifications on). */
    val footWorking: String = "",
    /** Who the person who answers is, in the transcript: simulated in the sample. */
    val agentLabel: String = "Agent",
)

val LocalCallCopy = staticCompositionLocalOf<CallCopy?> { null }

@Composable
fun sampleCopy(): CallCopy = CallCopy(
    company = stringResource(R.string.demo_company),
    fictional = true,
    note = stringResource(R.string.live_demo_note),
    mapLabel = stringResource(R.string.live_map_label),
    endedNote = stringResource(R.string.live_ended_fictional),
    joinNote = stringResource(R.string.live_join_note),
    phoneRing = false,
    footJoined = stringResource(R.string.live_foot_joined),
    footJoinedNote = stringResource(R.string.live_foot_joined_note),
    sample = true,
    footWorking = stringResource(R.string.live_foot_text),
    agentLabel = "Simulated agent",
)

@Composable
fun realCopy(company: String, reconnecting: Boolean = false): CallCopy = CallCopy(
    company = company,
    fictional = false,
    note = stringResource(R.string.real_call_note),
    mapLabel = stringResource(R.string.real_map_label, company),
    endedNote = null,
    joinNote = stringResource(R.string.real_join_note),
    phoneRing = true,
    footJoined = stringResource(R.string.real_foot_joined),
    footJoinedNote = stringResource(R.string.real_foot_joined_note),
    reconnecting = reconnecting,
    footWorking = stringResource(R.string.real_foot_text),
    agentLabel = "Agent",
)

/** The copy for the call on screen: the provided one, else the sample's. */
@Composable
fun callCopy(): CallCopy = LocalCallCopy.current ?: sampleCopy()
