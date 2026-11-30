// The pure rules of the call's foreground service (CallService): when the
// "a person answered" notification is posted or taken down, and the time limits
// the service and its wake lock work within. No Android imports, so plain JVM
// tests check them against the bundled Recording.
package site.hammerlimbo.onhold.call

import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.DEMO_JOIN_WINDOW_SECONDS
import site.hammerlimbo.onhold.core.Recording

/** What a delivered event does to the "a person answered" notification. */
enum class PersonAlert {
    /** Post it: a person answered and the app is not on screen (Requirement 6.2). */
    Post,

    /** Take it down: the user joined or the call ended, so it no longer holds. */
    Cancel,

    /** Leave it as it is. */
    Keep,
}

/**
 * [appVisible] is true while any of the app's activities is started. When it
 * is, the live screen gives the green moment, the chime and the haptic itself
 * (Requirement 6.3), so no notification is posted.
 */
fun personAlertFor(event: CallEventBody, appVisible: Boolean): PersonAlert = when (event) {
    is CallEventBody.PersonDetected -> if (appVisible) PersonAlert.Keep else PersonAlert.Post
    CallEventBody.UserJoined, is CallEventBody.CallEnded -> PersonAlert.Cancel
    else -> PersonAlert.Keep
}

object BackgroundCallLimits {
    /**
     * A `shortService` runs for about 3 minutes from `startForeground()`, then
     * gets `onTimeout` (https://developer.android.com/develop/background-work/services/fgs/service-types#short-service).
     */
    const val SHORT_SERVICE_MS = 180_000L

    /**
     * The wake lock's own timeout: never longer than the service may run, so
     * a lock that is somehow not released still lets go by then.
     */
    const val WAKE_LOCK_MS = SHORT_SERVICE_MS

    /** The Join_Window, which sets how late the `missed` ending can start. */
    const val JOIN_WINDOW_MS = DEMO_JOIN_WINDOW_SECONDS * 1_000L

    /**
     * The longest a replay of [recording] can run, from the start request to
     * its last entry, if nobody taps End: the latest an ending can start (the
     * last `main` entry, or the Join_Window running out after
     * `person_detected`, whichever is later), plus the longer ending.
     */
    fun longestCallMs(recording: Recording): Long {
        val lastMain = recording.main.last().offsetMs
        val person = recording.main.firstOrNull { it.event is CallEventBody.PersonDetected }?.offsetMs
        val latestEndingStart = if (person == null) lastMain else maxOf(lastMain, person + JOIN_WINDOW_MS)
        val longestEnding = listOf(recording.joined, recording.missed).maxOf { it.lastOrNull()?.offsetMs ?: 0L }
        return latestEndingStart + longestEnding
    }
}
