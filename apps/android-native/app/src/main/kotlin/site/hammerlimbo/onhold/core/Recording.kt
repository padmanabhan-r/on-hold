// A recorded demo call held as data, mirroring packages/protocol/src/recording.ts.
package site.hammerlimbo.onhold.core

import kotlinx.serialization.Serializable

/** Seconds the user has to join after a person answers on a recorded demo call. */
const val DEMO_JOIN_WINDOW_SECONDS = 30

@Serializable
data class RecordingEntry(val offsetMs: Long, val event: CallEventBody)

/**
 * [main] offsets count from the start request. [joined] and [missed] offsets
 * count from the moment the ending starts.
 */
@Serializable
data class Recording(
    val companyId: String,
    val main: List<RecordingEntry>,
    val joined: List<RecordingEntry>,
    val missed: List<RecordingEntry>,
)

/** The three parts of a Recording, used to look up the matching Map_View. */
enum class RecordingBranch { Main, Joined, Missed }

fun Recording.entries(branch: RecordingBranch): List<RecordingEntry> = when (branch) {
    RecordingBranch.Main -> main
    RecordingBranch.Joined -> joined
    RecordingBranch.Missed -> missed
}
