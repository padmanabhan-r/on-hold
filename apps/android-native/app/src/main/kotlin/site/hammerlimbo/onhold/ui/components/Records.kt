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

/** How a past call ended, in a few words: a past call card's title. */
@Composable
fun CallRecord.outcomeShort(): String = stringResource(
    when (outcome) {
        FinalCallStatus.Missed -> R.string.outcome_short_missed
        FinalCallStatus.CutOff -> R.string.outcome_short_cut_off
        FinalCallStatus.Ended -> if (joined) R.string.outcome_short_joined else R.string.outcome_short_ended
    },
)

/** How a past call ended, as the details page's headline (the live call's ended panel says the same). */
@Composable
fun CallRecord.outcomeTitle(): String = stringResource(
    when (outcome) {
        FinalCallStatus.Missed -> R.string.outcome_title_missed
        FinalCallStatus.CutOff -> R.string.outcome_title_cut_off
        FinalCallStatus.Ended -> if (joined) R.string.outcome_title_joined else R.string.outcome_title_ended
    },
)

/** A person answered and the user joined: the one outcome the green signal marks. */
val CallRecord.reachedPerson: Boolean get() = outcome == FinalCallStatus.Ended && joined

/** The keys pressed along the call's path, in order: "2 · 1". Empty when none were. */
fun CallRecord.keysPressed(): String =
    path.mapNotNull { (it.action as? MapViewAction.Key)?.keys }.joinToString(" · ")
