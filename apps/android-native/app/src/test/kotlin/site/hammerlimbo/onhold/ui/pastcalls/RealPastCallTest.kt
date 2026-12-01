package site.hammerlimbo.onhold.ui.pastcalls

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.store.CallRecord
import site.hammerlimbo.onhold.store.SavedState
import site.hammerlimbo.onhold.ui.components.Timing
import site.hammerlimbo.onhold.ui.components.TimingKind
import site.hammerlimbo.onhold.ui.components.timings
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

/** A real call in Past calls: the company's name, how long it ran, and its hold only when there was one. */
@RunWith(RobolectricTestRunner::class)
class RealPastCallTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private fun real(hold: Int, length: Int, outcome: FinalCallStatus = FinalCallStatus.Ended, joined: Boolean = true) = CallRecord(
        id = "call-$hold",
        startedAt = 1_796_142_060_000L,
        companyId = "westjet",
        outcome = outcome,
        holdSeconds = hold,
        path = emptyList(),
        summary = "Moved the flight to Friday morning.",
        joined = joined,
        real = true,
        companyName = "WestJet",
        lengthSeconds = length,
    )

    @Test
    fun `the times a call shows, as the web says them`() {
        assertEquals(listOf(Timing(TimingKind.Length, 300)), real(hold = 0, length = 300).timings())
        assertEquals(listOf(Timing(TimingKind.Length, 900), Timing(TimingKind.Hold, 600)), real(hold = 600, length = 900).timings())
        val sample = real(hold = 36, length = 0).copy(real = false, companyName = null, lengthSeconds = null)
        assertEquals(listOf(Timing(TimingKind.Hold, 36)), sample.timings())
    }

    @Test
    fun `a real call with no hold shows its length, its company and no fictional tag`() {
        rule.setContent {
            OnHoldTheme {
                PastCallsScreen(SavedState(calls = listOf(real(hold = 0, length = 125))), wide = false, onOpen = {}, onTryDemo = {}, onForget = {})
            }
        }
        rule.onNodeWithText("WestJet", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("CALL", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("2:05", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("HELD", useUnmergedTree = true).assertDoesNotExist()
        rule.onNodeWithText("Fictional", useUnmergedTree = true).assertDoesNotExist()
    }

    @Test
    fun `its details show the call length, the hold when there was one and no simulated note`() {
        rule.setContent {
            OnHoldTheme { PastCallScreen(real(hold = 600, length = 900, outcome = FinalCallStatus.Missed, joined = false), wide = false, onBack = {}) }
        }
        rule.onNodeWithText("Missed: you didn’t join in time", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("CALL LENGTH", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("15:00", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("10:00", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("The agent is simulated.", useUnmergedTree = true).assertDoesNotExist()
    }
}
