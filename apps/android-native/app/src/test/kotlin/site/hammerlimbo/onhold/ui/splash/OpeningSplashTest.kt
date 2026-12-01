package site.hammerlimbo.onhold.ui.splash

import android.content.ComponentName
import android.provider.Settings
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.rules.ActivityScenarioRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.RuleChain
import org.junit.rules.TestRule
import org.junit.runner.RunWith
import org.junit.runners.model.Statement
import org.robolectric.RobolectricTestRunner
import site.hammerlimbo.onhold.MainActivity
import site.hammerlimbo.onhold.OnHoldApplication
import site.hammerlimbo.onhold.R

/** Sets the system's animator duration scale before the activity is created. */
private fun animatorScale(scale: Float) = TestRule { base, _ ->
    object : Statement() {
        override fun evaluate() {
            val app: OnHoldApplication = ApplicationProvider.getApplicationContext()
            Settings.Global.putFloat(app.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, scale)
            base.evaluate()
        }
    }
}

private typealias MainRule = AndroidComposeTestRule<ActivityScenarioRule<MainActivity>, MainActivity>

private val MainRule.splash
    get() = onNodeWithContentDescription(activity.getString(R.string.splash_description))

/**
 * The app opens on New call, as the web app's /app does: its sample sticker
 * ("Try a sample call") is on screen.
 */
private fun MainRule.assertOnStartScreen() {
    val stickers = onAllNodesWithText("Try a sample call", substring = true, useUnmergedTree = true).fetchSemanticsNodes()
    assertTrue("New call's sample sticker is on screen", stickers.any { it.boundsInRoot.height > 0f })
}

/**
 * The opening splash on Robolectric, in the real MainActivity: the launcher
 * activity starts on the splash theme, the splash plays on every launch and
 * gives way to the start screen, and a tap skips it.
 */
@RunWith(RobolectricTestRunner::class)
class OpeningSplashTest {
    private val compose = createAndroidComposeRule<MainActivity>()

    @get:Rule val rules: RuleChain = RuleChain.outerRule(animatorScale(1f)).around(compose)

    @Test
    fun theLauncherActivityStartsOnTheSplashTheme() {
        val app: OnHoldApplication = ApplicationProvider.getApplicationContext()
        val info = app.packageManager.getActivityInfo(ComponentName(app, MainActivity::class.java), 0)
        assertEquals(R.style.Theme_OnHold_Splash, info.theme)
    }

    @Test
    fun theSplashPlaysThenNewCallShows() {
        compose.mainClock.autoAdvance = false
        compose.mainClock.advanceTimeByFrame()
        compose.splash.assertIsDisplayed()
        compose.mainClock.advanceTimeBy(SPLASH_MS / 2)
        compose.splash.assertIsDisplayed()
        compose.mainClock.advanceTimeBy(SPLASH_MS / 2 + 200)
        compose.splash.assertDoesNotExist()
        compose.assertOnStartScreen()
    }

    @Test
    fun aTapSkipsIt() {
        compose.mainClock.autoAdvance = false
        compose.mainClock.advanceTimeBy(300)
        compose.splash.performClick()
        compose.mainClock.advanceTimeByFrame()
        compose.splash.assertDoesNotExist()
        compose.assertOnStartScreen()
    }
}

/** With the system's animations removed, the splash's still final frame shows at once and leaves after a moment. */
@RunWith(RobolectricTestRunner::class)
class OpeningSplashStillTest {
    private val compose = createAndroidComposeRule<MainActivity>()

    @get:Rule val rules: RuleChain = RuleChain.outerRule(animatorScale(0f)).around(compose)

    @Test
    fun theStillFrameShowsAtOnceThenLeaves() {
        compose.mainClock.autoAdvance = false
        compose.mainClock.advanceTimeByFrame()
        compose.splash.assertIsDisplayed()
        compose.mainClock.advanceTimeBy(SPLASH_STILL_MS + 100)
        compose.splash.assertDoesNotExist()
        compose.assertOnStartScreen()
    }
}
