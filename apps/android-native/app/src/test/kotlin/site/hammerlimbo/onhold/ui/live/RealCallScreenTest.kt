package site.hammerlimbo.onhold.ui.live

import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import site.hammerlimbo.onhold.call.ActiveCall
import site.hammerlimbo.onhold.call.CallSession
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.core.loadBundledAssets
import site.hammerlimbo.onhold.live.LiveCallSession
import site.hammerlimbo.onhold.live.SocketConnector
import site.hammerlimbo.onhold.live.SocketEvents
import site.hammerlimbo.onhold.live.SocketLink
import site.hammerlimbo.onhold.ui.appWindow
import androidx.compose.material3.windowsizeclass.WindowHeightSizeClass
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

/** The live call screen for a real call: the real company's name, the phone-ring join, no sample wording. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h891dp-xxhdpi")
class RealCallScreenTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private class Socket : SocketConnector {
        var events: SocketEvents? = null

        override fun connect(events: SocketEvents): SocketLink {
            this.events = events
            return object : SocketLink {
                override fun send(text: String) = true

                override fun close() = Unit
            }
        }
    }

    private fun say(socket: Socket, seq: Int, at: Long, body: String) =
        socket.events!!.message("""{"callId":"call-1","seq":$seq,"at":$at,$body}""")

    private fun show(scope: TestScope, live: LiveCallSession) {
        val sample = CallSession(loadBundledAssets(), scope, Clock { scope.testScheduler.currentTime })
        val active = ActiveCall(sample).apply { show(live) }
        val viewModel = CallViewModel(sample, active)
        // The live screen animates for as long as it is shown: step the clock by hand.
        rule.mainClock.autoAdvance = false
        rule.setContent {
            OnHoldTheme {
                CompositionLocalProvider(LocalCallCopy provides realCopy("Apple Support")) {
                    LiveCallScreen(viewModel = viewModel, layout = appWindow(WindowWidthSizeClass.Compact, WindowHeightSizeClass.Expanded).live, onBackToStart = {})
                }
            }
        }
        rule.mainClock.advanceTimeBy(1_000)
    }

    @Test
    fun `a person answered on a real call says the phone rings, with no Join button or sample wording`() {
        val scope = TestScope()
        val socket = Socket()
        val live = LiveCallSession(null, socket, scope, Clock { scope.testScheduler.currentTime }, tickMs = null)
        live.begin("call-1", "Apple Support")
        socket.events!!.opened()
        say(socket, 0, 1_000, """"type":"call_started","companyId":"apple-support","goalLabel":"applecare"""")
        say(socket, 1, 2_000, """"type":"call_answered"""")
        say(socket, 2, 3_000, """"type":"person_detected","confidence":0.95""")
        scope.runCurrent()
        show(scope, live)
        rule.onNodeWithText("Apple Support", substring = true).assertExists()
        // Before the server opens the window (the notice is still playing): no countdown yet.
        rule.onNodeWithContentDescription("Telling them you’re joining", substring = true).assertExists()
        rule.onNodeWithText("Your phone will ring. Answer it and press 1 to join.").assertExists()
        rule.onNodeWithText("Join", substring = false).assertDoesNotExist()
        rule.onNodeWithText("Simulated", substring = true, ignoreCase = true).assertDoesNotExist()
        rule.onNodeWithText("Recorded demo", substring = true).assertDoesNotExist()
        rule.onNodeWithText("Cobweb Lane", substring = true).assertDoesNotExist()

        say(socket, 3, 9_000, """"type":"join_window_opened","seconds":60""")
        scope.runCurrent()
        rule.mainClock.advanceTimeBy(1_000)
        rule.onNodeWithText("Your phone is ringing. Answer it and press 1 to join.").assertExists()
        rule.onNodeWithContentDescription("60", substring = true).assertExists()
    }
}
