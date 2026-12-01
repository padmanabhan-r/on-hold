package site.hammerlimbo.onhold.ui.live

import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallProgress
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.Speaker
import site.hammerlimbo.onhold.store.CallRecord
import site.hammerlimbo.onhold.ui.components.outcomeShortRes
import site.hammerlimbo.onhold.ui.components.outcomeTitleRes
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

/**
 * The native app says what the web app says (the owner's rule, 1 Dec 2026:
 * Android in sync with the web): the end of a call, the sample's honesty,
 * past-call outcomes, and the assistant's spoken words in the transcript.
 */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h891dp-xxhdpi")
class WebParityTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private fun ended(outcome: CallOutcome, real: Boolean, actions: EndActions) {
        rule.setContent {
            OnHoldTheme {
                val copy = if (real) realCopy("WestJet") else sampleCopy()
                CompositionLocalProvider(LocalCallCopy provides copy, LocalEndActions provides actions) {
                    EndedPanel(outcome = outcome, summary = "The assistant pressed 2, then 1.", onBackToStart = {})
                }
            }
        }
    }

    @Test
    fun `the sample, joined, ends on You're through with two ways on`() {
        var again = 0
        var real = 0
        ended(CallOutcome.Joined, real = false, EndActions(onPrimary = { again++ }, onCallReal = { real++ }, onSeeSaved = {}, onSeePastCalls = {}))
        rule.onNodeWithText("You’re through").assertExists()
        rule.onNodeWithText("On a real call you’d be talking to Morgan now.").assertExists()
        rule.onNodeWithText("Run the sample again").performClick()
        rule.onNodeWithText("Call a real company").performClick()
        rule.onNodeWithText("See the saved menu").assertExists()
        assertEquals(1, again)
        assertEquals(1, real)
    }

    @Test
    fun `a missed sample says who was missed and offers Call again`() {
        ended(CallOutcome.Missed, real = false, EndActions(onPrimary = {}, onCallReal = {}, onSeeSaved = {}))
        rule.onNodeWithText("You missed Morgan. Call again — the saved menu goes straight to the queue.").assertExists()
        rule.onNodeWithText("Call again").assertExists()
        rule.onNodeWithText("You’re through").assertDoesNotExist()
    }

    @Test
    fun `a real call ends on Start another call, with no sample wording`() {
        ended(CallOutcome.Ended, real = true, EndActions(onPrimary = {}, onCallReal = {}))
        rule.onNodeWithText("Start another call").assertExists()
        rule.onNodeWithText("Call a real company").assertDoesNotExist()
        rule.onNodeWithText("Run the sample again").assertDoesNotExist()
    }

    @Test
    fun `what On Hold says is the transcript's latest line, from the assistant`() {
        val said = DeliveredEvent("c", 3, 3_000L, CallEventBody.SpeechSaid("I have a question about baggage."), position = null)
        val progress = CallProgress.start(site.hammerlimbo.onhold.map.LivePathView().startView()).after(said, null)
        assertEquals("I have a question about baggage.", progress.transcript?.text)
        assertEquals(Speaker.Assistant, progress.transcript?.speaker)
    }

    private fun record(joined: Boolean, real: Boolean, answered: Boolean? = null, endedByYou: Boolean? = null) = CallRecord(
        id = "x", startedAt = 0L, companyId = if (real) "westjet" else "demo-helpline", outcome = FinalCallStatus.Ended,
        holdSeconds = 0, path = emptyList(), joined = joined, real = real, answered = answered, endedByYou = endedByYou,
    )

    @Test
    fun `past calls say how they ended in the web's words`() {
        assertEquals(R.string.outcome_short_sample, record(joined = true, real = false).outcomeShortRes())
        assertEquals(R.string.outcome_title_sample, record(joined = true, real = false).outcomeTitleRes())
        assertEquals(R.string.outcome_short_joined, record(joined = true, real = true).outcomeShortRes())
        assertEquals(R.string.outcome_short_ended_by_you, record(joined = false, real = true, answered = false, endedByYou = true).outcomeShortRes())
        assertEquals(R.string.outcome_short_no_person, record(joined = false, real = true, answered = false, endedByYou = false).outcomeShortRes())
        assertEquals(R.string.outcome_short_ended, record(joined = false, real = true).outcomeShortRes())
    }
}
