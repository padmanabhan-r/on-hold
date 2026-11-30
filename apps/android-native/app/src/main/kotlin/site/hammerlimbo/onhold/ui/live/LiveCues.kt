// The haptics and the sound the live call screen gives (DESIGN.md: a
// KeyboardTap on each key press, a Confirm and a sound when a person answers;
// Requirements 6.3, 8.2). Each fires once per delivered event: the screen
// keeps a [CueMark] of how far it has read the call, saved across rotation,
// so recomposing or rebuilding the screen never fires one again. An event
// that arrived while the screen wasn't showing it (the app in the background)
// is passed over: a burst of old key taps on return would say nothing true.
// Pure Kotlin, so it is unit-tested.
package site.hammerlimbo.onhold.ui.live

import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.DeliveredEvent

enum class Cue {
    /** A key was pressed: a KeyboardTap haptic. */
    KeyPress,

    /** A person answered: a Confirm haptic and the chime. */
    PersonAnswered,
}

/** How far the screen has read a call: [count] events of the call [callId]. */
data class CueMark(val callId: String?, val count: Int) {
    companion object {
        /** Everything in [events] already read: what a screen opened mid-call starts from. */
        fun after(events: List<DeliveredEvent>): CueMark = CueMark(events.firstOrNull()?.callId, events.size)
    }
}

/** The cues to give now, and the mark to keep. */
data class CueRead(val cues: List<Cue>, val mark: CueMark)

object LiveCues {
    /** An event older than this when the screen reads it gives no cue. */
    const val FRESH_MS = 1_500L

    /**
     * Reads the events of [events] after [mark] at [now] (the clock the
     * events' `at` is on). A different call ID, or fewer events than marked,
     * means a new call, read from its start.
     */
    fun read(mark: CueMark, events: List<DeliveredEvent>, now: Long): CueRead {
        val id = events.firstOrNull()?.callId
        val from = if (id != mark.callId || events.size < mark.count) 0 else mark.count
        val cues = events.subList(from, events.size)
            .filter { now - it.at <= FRESH_MS }
            .mapNotNull { cueFor(it.event) }
        return CueRead(cues, CueMark(id, events.size))
    }

    fun cueFor(event: CallEventBody): Cue? = when (event) {
        is CallEventBody.KeyPressed -> Cue.KeyPress
        is CallEventBody.PersonDetected -> Cue.PersonAnswered
        else -> null
    }
}
