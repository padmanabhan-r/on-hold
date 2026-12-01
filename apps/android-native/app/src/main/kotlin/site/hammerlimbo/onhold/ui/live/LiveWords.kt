// The words the live call screen derives from the call: the hold time as
// shown and as spoken, the timer's label, "The path so far" as text, the
// transcript speaker, the head line over the map and the call's outcome. The
// same words as the web (call-state.ts formatDuration, map/words.ts,
// TranscriptLine.tsx, LiveCallScreen.tsx). Pure Kotlin, so it is unit-tested.
package site.hammerlimbo.onhold.ui.live

import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallScreenState
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.MapView
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.core.MapViewNode
import site.hammerlimbo.onhold.core.NodeKind
import site.hammerlimbo.onhold.core.OutcomeKind
import site.hammerlimbo.onhold.core.Speaker
import site.hammerlimbo.onhold.map.NodeNames

/** How the call came out, once it has ended. */
enum class CallOutcome { Joined, Missed, EndedByUser, Ended, CutOff }

object LiveWords {
    /** m:ss, or h:mm:ss from an hour, as call-state.ts `formatDuration`. */
    fun formatDuration(seconds: Int): String {
        val whole = maxOf(0, seconds)
        val h = whole / 3600
        val m = (whole % 3600) / 60
        val s = (whole % 60).toString().padStart(2, '0')
        return if (h == 0) "$m:$s" else "$h:${m.toString().padStart(2, '0')}:$s"
    }

    /** The hold time as TalkBack reads it: "1 minute 5 seconds". */
    fun spokenDuration(seconds: Int): String {
        val whole = maxOf(0, seconds)
        val h = whole / 3600
        val m = (whole % 3600) / 60
        val s = whole % 60
        val parts = mutableListOf<String>()
        if (h > 0) parts += plural(h, "hour")
        if (m > 0) parts += plural(m, "minute")
        if (s > 0 || parts.isEmpty()) parts += plural(s, "second")
        return parts.joinToString(" ")
    }

    private fun plural(n: Int, unit: String) = if (n == 1) "1 $unit" else "$n ${unit}s"

    /** One label for the timer everywhere (StatusPanel.tsx `TIMER_LABEL`). */
    const val TIMER_LABEL = "Time on hold"

    /** Before the hold starts there is no hold time yet: said so, not a stalled 0:00. */
    const val NOT_ON_HOLD = "Not on hold yet"

    /** Who said a transcript line. In the sample the agent is simulated, so it says so (Requirement 5.8). */
    fun speaker(speaker: Speaker, sample: Boolean = true): String = when (speaker) {
        Speaker.Menu -> "Menu"
        Speaker.Assistant -> "Assistant"
        Speaker.Agent -> if (sample) "Simulated agent" else "Agent"
    }

    /** What the assistant did, for "The path so far" (map/words.ts `actionWords`). */
    fun actionWords(action: MapViewAction): String = when (action) {
        MapViewAction.Connect -> "Connected"
        MapViewAction.Wait -> "Waited"
        is MapViewAction.Key -> "Pressed ${action.keys}"
        is MapViewAction.Speech -> "Said \u201C${action.phrase}\u201D"
    }

    /** What was heard after it (map/words.ts `heardWords`); in the sample the person is the simulated agent. */
    fun heardWords(heard: MapViewNode, sample: Boolean = true): String {
        if (heard.kind == NodeKind.Prompt) return "\u201C${heard.text.orEmpty()}\u201D"
        return when (heard.outcome) {
            OutcomeKind.Queue -> "Reached the queue"
            OutcomeKind.Person -> if (sample) "A person answered (simulated agent)" else "A person answered"
            OutcomeKind.Message -> "Message: \u201C${heard.text.orEmpty()}\u201D"
            OutcomeKind.CutOff -> "The call was cut off"
            OutcomeKind.Unknown, null -> "Something it couldn\u2019t tell"
        }
    }

    /** The head line over the map: the short name of each node on the path after the start, in order. */
    fun headSegments(view: MapView): List<String> {
        val names = NodeNames.of(view)
        return view.nodes
            .filter { it.active && it.kind != NodeKind.Start }
            .sortedBy { it.depth }
            .map { names[it.id].orEmpty() }
    }

    /** The head line shows while the call works through the menu, holds or is answered. */
    fun showHeadLine(status: CallStatus?): Boolean =
        status == CallStatus.InMenu || status == CallStatus.OnHold || status == CallStatus.PersonAnswered

    /**
     * How the call came out, or null while it is live. End sends the one
     * `call_ended` with no Recording position, so that is how a call the
     * user ended is told apart from one the Recording ended.
     */
    fun outcome(state: CallScreenState): CallOutcome? = when (state.endedAs) {
        null -> null
        FinalCallStatus.Missed -> CallOutcome.Missed
        FinalCallStatus.CutOff -> CallOutcome.CutOff
        FinalCallStatus.Ended -> when {
            state.userJoined -> CallOutcome.Joined
            endedByUser(state) -> CallOutcome.EndedByUser
            else -> CallOutcome.Ended
        }
    }

    private fun endedByUser(state: CallScreenState): Boolean {
        val last = state.lastEvent ?: return false
        return last.position == null && last.event is CallEventBody.CallEnded
    }

    /** The outcome as the ended panel's title. */
    fun outcomeTitle(outcome: CallOutcome): String = when (outcome) {
        CallOutcome.Joined -> "You joined, then the call ended"
        CallOutcome.Missed -> "Missed: you didn\u2019t join in time"
        CallOutcome.EndedByUser -> "You ended the call"
        CallOutcome.Ended -> "Call ended"
        CallOutcome.CutOff -> "The call was cut off"
    }

    /** The summary, or what to say while there is none. In the sample after Join, nobody talked (sample.ts). */
    fun summaryText(state: CallScreenState, outcome: CallOutcome, sample: Boolean = false): String {
        val summary = state.summary ?: return when (outcome) {
            CallOutcome.EndedByUser -> "No summary: the call ended before one was written."
            else -> "The summary arrives in a moment."
        }
        return if (sample) sampleSummary(summary, state.userJoined) else summary
    }

    /** The recording's "You joined the call." after Join becomes what a real call would do (sample.ts `sampleSummary`). */
    fun sampleSummary(summary: String, joined: Boolean): String =
        if (!joined) summary else summary.replace(Regex("\\s*You joined the call\\.?\\s*$"), " $SAMPLE_SUMMARY_END")

    const val SAMPLE_SUMMARY_END = "In a real call you\u2019d have joined here."

    /** The missed line on the ended panel (LiveCallScreen.tsx `missedText`). */
    fun missedText(agent: String?, saved: Boolean): String =
        "You missed ${agent ?: "them"}." + if (saved) " Call again \u2014 the saved menu goes straight to the queue." else " Call again when you\u2019re ready."
}

/** Which arrangement of the compact live screen the map's height follows. */
enum class LivePhase { Working, Answered, Ended }

/**
 * The map's height on a phone, in dp, for a screen [screenHeight] dp tall
 * (edge to edge): the web's `--map-height` rules (app.css, "Live call"), with
 * 100dvh as the screen height. While a person answers the map gives up room
 * so the green panel and Join fit; on a short phone (700 dp or less) it keeps
 * enough to stay readable while the panels scroll under it.
 */
fun liveMapHeight(screenHeight: Float, phase: LivePhase): Float = when (phase) {
    LivePhase.Answered -> (screenHeight - 610f).coerceIn(150f, 300f)
    LivePhase.Ended -> (screenHeight - 520f).coerceIn(280f, 340f)
    LivePhase.Working ->
        if (screenHeight <= SHORT_PHONE) {
            maxOf(270f, screenHeight - 370f)
        } else {
            (screenHeight - 430f).coerceIn(150f, maxOf(338f, screenHeight * 0.45f))
        }
}

/** At or below this height (dp) a phone is short: the timer and the join panel shrink. */
const val SHORT_PHONE = 700f

/**
 * Whether a window [screenHeight] dp tall is short for the live call at
 * [fontScale]: text grows with the font size and the window doesn't, so the
 * height counts in units of the font size (at 2.0, a 1080 dp phone is short).
 */
fun isShortPhone(screenHeight: Float, fontScale: Float): Boolean =
    screenHeight / maxOf(1f, fontScale) <= SHORT_PHONE
