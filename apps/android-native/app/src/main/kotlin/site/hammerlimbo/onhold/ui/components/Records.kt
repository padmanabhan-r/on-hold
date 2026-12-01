// Names and dates on the Saved menus and Past calls tabs (companies.ts and
// format.ts on the web), and how a past call ended, in words.
package site.hammerlimbo.onhold.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.store.CallRecord
import java.text.DateFormat
import java.util.Date

/** The demo helpline's company ID, as in packages/protocol. */
const val DEMO_COMPANY_ID = "demo-helpline"

/** Whether [companyId] is the fictional demo company, which carries its Fictional tag wherever it appears. */
fun isFictional(companyId: String): Boolean = companyId == DEMO_COMPANY_ID

/** The company's name as the screens show it: the demo's full name, or the ID for any other. */
@Composable
fun companyName(companyId: String): String =
    if (companyId == DEMO_COMPANY_ID) stringResource(R.string.demo_company) else companyId

/** The name a past call shows: a real call's company as the server listed it, else by its ID. */
@Composable
fun CallRecord.shownName(): String = companyName ?: companyName(companyId)

/** One of a past call's times. */
enum class TimingKind { Length, Hold }

data class Timing(val kind: TimingKind, val seconds: Int)

/**
 * The times a past call shows, as the web says them: how long it ran, and its
 * time on hold only when there was a hold. A sample kept before lengths were
 * recorded shows its hold alone. The last one is the card's.
 */
fun CallRecord.timings(): List<Timing> = when {
    lengthSeconds == null -> listOf(Timing(TimingKind.Hold, holdSeconds))
    else -> listOfNotNull(
        Timing(TimingKind.Length, lengthSeconds),
        Timing(TimingKind.Hold, holdSeconds).takeIf { holdSeconds > 0 },
    )
}

/** The recorded sample: it opens no line, so it carries a Sample tag and never claims a conversation. */
val CallRecord.sample: Boolean get() = !real

/** The summary as shown: in the sample after Join, "You joined the call." says what a real call would do (sample.ts). */
val CallRecord.shownSummary: String?
    get() = summary?.let { if (sample) site.hammerlimbo.onhold.ui.live.LiveWords.sampleSummary(it, joined) else it }

/** Dates and times in the phone's own locale and time zone, read when called, as format.ts does. */
object RecordDates {
    /** "1 Dec 2026" */
    fun date(atMs: Long): String = DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(atMs))

    /** "1 Dec 2026, 9:41 pm" */
    fun dateTime(atMs: Long): String =
        "${date(atMs)}, ${DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(atMs))}"
}

/** The Call_Status a past call ended in, for its status words. */
fun CallRecord.endStatus(): CallStatus = when (outcome) {
    FinalCallStatus.Ended -> CallStatus.Ended
    FinalCallStatus.Missed -> CallStatus.Missed
    FinalCallStatus.CutOff -> CallStatus.CutOff
}

/** How a past call ended, in a word or two: a past call card's title (PastCallsScreen.tsx `outcomeWord`). */
@Composable
fun CallRecord.outcomeShort(): String = stringResource(outcomeShortRes())

fun CallRecord.outcomeShortRes(): Int = when (outcome) {
    FinalCallStatus.Missed -> R.string.outcome_short_missed
    FinalCallStatus.CutOff -> R.string.outcome_short_cut_off
    FinalCallStatus.Ended -> when {
        joined -> if (sample) R.string.outcome_short_sample else R.string.outcome_short_joined
        answered == false -> if (endedByYou == true) R.string.outcome_short_ended_by_you else R.string.outcome_short_no_person
        else -> R.string.outcome_short_ended
    }
}

/** How a past call ended, in full: the details page's headline (PastCallsScreen.tsx `outcomeText`). */
@Composable
fun CallRecord.outcomeTitle(): String = stringResource(outcomeTitleRes())

fun CallRecord.outcomeTitleRes(): Int = when (outcome) {
    FinalCallStatus.Missed -> R.string.outcome_title_missed
    FinalCallStatus.CutOff -> R.string.outcome_title_cut_off
    FinalCallStatus.Ended -> when {
        joined -> if (sample) R.string.outcome_title_sample else R.string.outcome_title_joined
        answered == false -> if (endedByYou == true) R.string.outcome_title_ended_by_you else R.string.outcome_title_no_person
        else -> R.string.outcome_title_ended
    }
}

/** A person answered and the user joined: the one outcome the green signal marks. */
val CallRecord.reachedPerson: Boolean get() = outcome == FinalCallStatus.Ended && joined

/** The keys pressed along the call's path, in order: "2 · 1". Empty when none were. */
fun CallRecord.keysPressed(): String =
    path.mapNotNull { (it.action as? MapViewAction.Key)?.keys }.joinToString(" · ")
