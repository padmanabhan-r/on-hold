// The pure rules of the call's foreground service (CallService): when the
// "A person answered" notification is posted or taken down, and the time limits
// the service and its wake lock work within. No Android imports, so plain JVM
// tests check them against the bundled Recording.
package site.hammerlimbo.onhold.call

import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.DEMO_JOIN_WINDOW_SECONDS
import site.hammerlimbo.onhold.core.Recording

/** What a delivered event does to the "a person answered" notification. */
enum class PersonAlert {
    /** Post it: a person answered (Requirement 6.2). */
    Post,

    /** Take it down: the user joined or the call ended, so it no longer holds. */
    Cancel,

    /** Leave it as it is. */
    Keep,
}

/**
 * The moment a person answers is never missed: the notification is posted
 * whether or not the app is on screen, with the live screen's green moment,
 * chime and haptic beside it when it is (Requirement 6.3).
 */
fun personAlertFor(event: CallEventBody): PersonAlert = when (event) {
    is CallEventBody.PersonDetected -> PersonAlert.Post
    CallEventBody.UserJoined, is CallEventBody.CallEnded -> PersonAlert.Cancel
    else -> PersonAlert.Keep
}

/**
 * The service's type for each kind of call: the sample is a few minutes long,
 * a `shortService`; a real call can wait on hold far longer and keeps the
 * App_Socket open to the server, a `dataSync`
 * (https://developer.android.com/develop/background-work/services/fgs/service-types#data-sync).
 * Below Android 14 no type is passed.
 */
fun serviceTypeFor(kind: CallKind, sdkInt: Int): Int = when {
    sdkInt < 34 -> 0
    kind == CallKind.Real -> FGS_TYPE_DATA_SYNC
    else -> FGS_TYPE_SHORT_SERVICE
}

/** ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC and _SHORT_SERVICE, kept here so the rule stays plain JVM. */
const val FGS_TYPE_DATA_SYNC = 1
const val FGS_TYPE_SHORT_SERVICE = 2048

object BackgroundCallLimits {
    /**
     * A real call's wake lock: longer than any call the server allows, so the
     * socket and the hold timer keep going with the screen off; released the
     * moment the call ends.
     */
    const val REAL_WAKE_LOCK_MS = 90 * 60_000L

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
