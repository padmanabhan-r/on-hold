// The Google Play store screenshots (Requirement 10), rendered from the real
// screens on Robolectric (native graphics) with Roborazzi, at the exact pixel
// sizes Play is given: a phone at 1080×2160, a 7-inch tablet at 1224×2176 and
// a 10-inch tablet at 1602×2848. The tablets show the Wide_Window layouts.
//
// Record them with `./gradlew recordRoborazziDebug`; a plain test run renders
// them without writing. Each state is fixed: the demo call runs on a virtual
// clock frozen at a chosen moment, and the Compose clock is stepped by hand,
// so the frames caught mid-motion (a key's flash and ripple, the arrows on
// hold, the green race to the person) come out the same every time.
package site.hammerlimbo.onhold.screenshots

import androidx.compose.runtime.CompositionLocalProvider
import site.hammerlimbo.onhold.call.ActiveCall
import site.hammerlimbo.onhold.live.LiveCallSession
import site.hammerlimbo.onhold.live.SocketEvents
import site.hammerlimbo.onhold.live.SocketLink
import site.hammerlimbo.onhold.ui.live.LocalCallCopy
import site.hammerlimbo.onhold.ui.live.realCopy
import okhttp3.OkHttpClient
import site.hammerlimbo.onhold.net.Account
import site.hammerlimbo.onhold.net.Company
import site.hammerlimbo.onhold.net.JoinBy
import site.hammerlimbo.onhold.net.ServerApi
import site.hammerlimbo.onhold.net.StartResult
import site.hammerlimbo.onhold.ui.newcall.CallForm
import site.hammerlimbo.onhold.ui.newcall.NewCallModel
import site.hammerlimbo.onhold.ui.newcall.NewCallScreen
import site.hammerlimbo.onhold.ui.newcall.SignIn
import android.Manifest
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onRoot
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import site.hammerlimbo.onhold.call.CallSession
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.activePath
import site.hammerlimbo.onhold.core.advanceTo
import site.hammerlimbo.onhold.core.loadBundledAssets
import site.hammerlimbo.onhold.store.CallRecord
import site.hammerlimbo.onhold.store.SavedMenu
import site.hammerlimbo.onhold.store.SavedState
import site.hammerlimbo.onhold.ui.AppShell
import site.hammerlimbo.onhold.ui.AppTab
import site.hammerlimbo.onhold.ui.AppWindow
import site.hammerlimbo.onhold.ui.appWindow
import site.hammerlimbo.onhold.ui.live.LiveCallScreen
import site.hammerlimbo.onhold.ui.pastcalls.PastCallScreen
import site.hammerlimbo.onhold.ui.plans.PlansScreen
import site.hammerlimbo.onhold.ui.saved.SavedMenusScreen
import site.hammerlimbo.onhold.ui.start.NotificationAccess
import site.hammerlimbo.onhold.ui.start.StartScreen
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme
import java.util.TimeZone

/** The screenshots of one device, written to `store/<device>/`. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
abstract class StoreScreenshots(private val device: String) {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private val assets = loadBundledAssets()

    /** The saved menu and two past calls of the bundled demo: one joined, one missed. */
    private val saved: SavedState by lazy {
        val joined = assets.mapViews.joined.last()
        val missed = assets.mapViews.missed.last()
        fun summary(entries: List<site.hammerlimbo.onhold.core.RecordingEntry>) =
            (entries.last().event as CallEventBody.Summary).text
        SavedState(
            menus = listOf(SavedMenu("demo-helpline", joined, DAY + 400_000)),
            calls = listOf(
                CallRecord("missed", DAY, "demo-helpline", FinalCallStatus.Missed, 36, missed.activePath(), summary(assets.recording.missed), joined = false, mapView = missed),
                CallRecord("joined", DAY + 300_000, "demo-helpline", FinalCallStatus.Ended, 36, joined.activePath(), summary(assets.recording.joined), joined = true, mapView = joined),
            ),
        )
    }

    @Before
    fun setUp() {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"))
        val activity = rule.activity
        // Motion on, so the frames show it; notifications allowed, as after the first call's question.
        Settings.Global.putFloat(activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        shadowOf(activity.application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        WindowCompat.setDecorFitsSystemWindows(activity.window, false)
        rule.mainClock.autoAdvance = false
    }

    /** Renders [content] in the app's theme, with a phone's status and gesture bars, [settleMs] in, and writes it. */
    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    private fun shoot(name: String, settleMs: Long = 1_200, folder: String = "store", content: @Composable (AppWindow) -> Unit) {
        val activity = rule.activity
        rule.setContent {
            val size = calculateWindowSizeClass(activity)
            OnHoldTheme { content(appWindow(size.widthSizeClass, size.heightSizeClass)) }
        }
        val px = activity.resources.displayMetrics.density
        val insets = WindowInsetsCompat.Builder()
            .setInsets(WindowInsetsCompat.Type.statusBars(), Insets.of(0, (24 * px).toInt(), 0, 0))
            .setInsets(WindowInsetsCompat.Type.navigationBars(), Insets.of(0, 0, 0, (24 * px).toInt()))
            .build()
        rule.runOnIdle { ViewCompat.dispatchApplyWindowInsets(activity.window.decorView, insets) }
        rule.mainClock.advanceTimeBy(settleMs)
        rule.onRoot().captureRoboImage("../$folder/$device/$name.png")
    }

    /** A tab inside the app's own navigation bar or rail. */
    @Composable
    private fun Tab(window: AppWindow, tab: AppTab, content: @Composable (Modifier) -> Unit) {
        AppShell(window = window, selected = tab, showNavigation = true, onOpen = {}, content = content)
    }

    /** The live call, full screen, with the demo call's clock frozen at [atMs] (joined at [joinAtMs]). */
    private fun live(name: String, atMs: Long, joinAtMs: Long? = null) {
        val scope = TestScope()
        val session = CallSession(assets, scope, Clock { scope.testScheduler.currentTime })
        val viewModel = CallViewModel(session)
        session.start()
        if (joinAtMs != null) {
            scope.advanceTo(joinAtMs)
            session.join()
        }
        scope.advanceTo(atMs)
        shoot(name) { window ->
            AppShell(window = window, selected = null, showNavigation = false, onOpen = {}) { modifier ->
                LiveCallScreen(viewModel = viewModel, layout = window.live, onBackToStart = {}, modifier = modifier)
            }
        }
    }

    /** The Call tab as the app opens on it, like the web app's /app: the sample sticker and the sign-in. */
    @Test
    fun s1_call() = shoot("01-call") { window ->
        val model = NewCallModel(ServerApi(OkHttpClient()), TestScope()) { _, _ -> StartResult.Offline }
        model.readsServer = false
        model.show(SignIn.SignedOut, listOf(Company("westjet", "WestJet", false, true), Company("apple-support", "Apple Support", false, true)))
        Tab(window, AppTab.Call) { modifier ->
            NewCallScreen(
                model = model,
                wide = window.wide,
                callLive = false,
                onSample = {},
                onBackToCall = {},
                onStarted = {},
                modifier = modifier,
            )
        }
    }

    /** Just after pressing 2: the key's flash and ripple, and the arrows down the chosen line. */
    @Test
    fun s2_keys() = live("02-pressing-keys", atMs = 3_850)

    /** On hold: arrows streaming down the path, the pager ring chasing, the timer and waveform. */
    @Test
    fun s3_hold() = live("03-on-hold", atMs = 33_400)

    /** A person answered: the green race to the person and the large Join. */
    @Test
    fun s4_answered() = live("04-person-answered", atMs = 51_300)

    @Test
    fun s5_pastCall() = shoot("05-past-call") { window ->
        Tab(window, AppTab.PastCalls) { modifier ->
            PastCallScreen(call = saved.calls.last(), wide = window.wide, onBack = {}, modifier = modifier)
        }
    }

    @Test
    fun s6_savedMenus() = shoot("06-saved-menus") { window ->
        Tab(window, AppTab.SavedMenus) { modifier ->
            SavedMenusScreen(saved = saved, wide = window.wide, onTryDemo = {}, onForget = {}, modifier = modifier)
        }
    }

    @Test
    fun s7_plans() = shoot("07-plans") { window ->
        Tab(window, AppTab.Plans) { modifier -> PlansScreen(wide = window.wide, onTryDemo = {}, modifier = modifier) }
    }

    @Test
    fun s8_callACompany() = shoot("08-call-a-company") { window ->
        val model = NewCallModel(ServerApi(OkHttpClient()), TestScope()) { _, _ -> StartResult.Offline }
        model.readsServer = false
        model.show(
            SignIn.SignedIn(Account("+•••••••34", JoinBy.Phone, reviewer = false)),
            listOf(Company("westjet", "WestJet", false, true), Company("apple-support", "Apple Support", false, true)),
        )
        Tab(window, AppTab.Call) { modifier ->
            NewCallScreen(
                model = model,
                wide = window.wide,
                callLive = false,
                onSample = {},
                onBackToCall = {},
                onStarted = {},
                modifier = modifier,
                initialForm = CallForm(companyId = "westjet", reason = "Move my flight to Friday morning"),
            )
        }
    }

    /**
     * A real call on hold with Listen in on, and a person answering, written to
     * `screenshots/<device>/` (not the store: the store shows the sample).
     */
    private fun real(name: String, events: List<String>, listen: Boolean) {
        val scope = TestScope()
        var link: SocketEvents? = null
        val live = LiveCallSession(null, { e -> link = e; object : SocketLink {
            override fun send(text: String) = true
            override fun close() = Unit
        } }, scope, Clock { scope.testScheduler.currentTime })
        live.begin("call-1", "WestJet")
        link!!.opened()
        events.forEachIndexed { seq, body -> link!!.message("""{"callId":"call-1","seq":$seq,"at":${(seq + 1) * 4_000L},$body}""") }
        if (listen) live.listen(true)
        // Four and a half minutes on hold, then the ticker's next beat.
        scope.advanceTimeBy(if (listen) 270_000 else 290_000)
        scope.runCurrent()
        val sample = CallSession(assets, scope, Clock { scope.testScheduler.currentTime })
        val viewModel = CallViewModel(sample, ActiveCall(sample).apply { show(live) })
        shoot(name, folder = "screenshots") { window ->
            AppShell(window = window, selected = null, showNavigation = false, onOpen = {}) { modifier ->
                CompositionLocalProvider(LocalCallCopy provides realCopy("WestJet")) {
                    LiveCallScreen(viewModel = viewModel, layout = window.live, onBackToStart = {}, modifier = modifier)
                }
            }
        }
    }

    private val realMenu = listOf(
        """"type":"call_started","companyId":"westjet","goalLabel":"change a flight"""",
        """"type":"call_answered"""",
        """"type":"menu_heard","text":"For changes to an existing booking, press 2.","confidence":0.92""",
        """"type":"key_pressed","keys":"2","reason":"Changes to an existing booking"""",
        """"type":"on_hold"""",
    )

    @Test
    fun r1_realOnHoldListening() = real("real-1-on-hold-listening", realMenu, listen = true)

    @Test
    fun r2_realPersonAnswered() = real(
        "real-2-person-answered",
        realMenu + """"type":"person_detected","confidence":0.94""" + """"type":"join_window_opened","seconds":60""",
        listen = false,
    )

    private companion object {
        /** 1 Dec 2026, 16:21 UTC. */
        const val DAY = 1_796_142_060_000L
    }
}

/** 1080×2160: a phone. */
@Config(qualifiers = "w540dp-h1080dp-xhdpi")
class PhoneStoreScreenshots : StoreScreenshots("phone")

/** 1224×2176: a 7-inch tablet, in the Wide_Window layouts. */
@Config(qualifiers = "w612dp-h1088dp-xhdpi")
class Tablet7StoreScreenshots : StoreScreenshots("tablet-7")

/** 1602×2848: a 10-inch tablet, in the Wide_Window layouts. */
@Config(qualifiers = "w801dp-h1424dp-xhdpi")
class Tablet10StoreScreenshots : StoreScreenshots("tablet-10")
