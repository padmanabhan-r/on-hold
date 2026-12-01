package site.hammerlimbo.onhold

import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.viewmodel.compose.viewModel
import site.hammerlimbo.onhold.call.CallNotifications
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.ui.OnHoldApp
import site.hammerlimbo.onhold.ui.appWindow
import site.hammerlimbo.onhold.ui.motion.LocalReducedMotion
import site.hammerlimbo.onhold.ui.splash.OpeningSplash
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

class MainActivity : ComponentActivity() {
    /** Set when a call notification was tapped; cleared once the live call is open. */
    private val openLiveCall = mutableStateOf(false)

    /** The opening splash is playing over the app (OpeningSplash). */
    private val splashing = mutableStateOf(false)

    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        // The system's splash: the still icon on the graphite bench (Theme.OnHold.Splash). It
        // fades out over the opening splash, which starts on the same bench, so the two read
        // as one screen.
        installSplashScreen().setOnExitAnimationListener { provider ->
            provider.view.animate().alpha(0f).setDuration(SYSTEM_SPLASH_FADE_MS).withEndAction { provider.remove() }.start()
        }
        // Dark only: light status and navigation bar icons on the bench.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        // After a recreation the back stack is restored, so the tap was already handled.
        if (savedInstanceState == null) {
            // Every launch plays the splash, except one from a call notification, which
            // goes straight to the call: a person may be waiting.
            splashing.value = !CallNotifications.opensLiveCall(intent)
            handleNotification(intent)
        }
        setContent {
            // Activity-scoped: a thin reader of the app's CallSession, which owns the call.
            val callViewModel = viewModel<CallViewModel>(factory = CallViewModel.Factory)
            val sizeClass = calculateWindowSizeClass(this)
            OnHoldTheme {
                // The start screen is ready beneath the splash, so it never delays the demo.
                Box(Modifier.fillMaxSize()) {
                    OnHoldApp(
                        window = appWindow(sizeClass.widthSizeClass, sizeClass.heightSizeClass),
                        callViewModel = callViewModel,
                        openLiveCall = openLiveCall.value,
                        onLiveCallOpened = { openLiveCall.value = false },
                    )
                    if (splashing.value) {
                        OpeningSplash(reducedMotion = LocalReducedMotion.current, onDone = { splashing.value = false })
                    }
                }
            }
        }
    }

    // A notification tapped while the activity is running (SINGLE_TOP | CLEAR_TOP).
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (CallNotifications.opensLiveCall(intent)) splashing.value = false
        handleNotification(intent)
    }

    /**
     * The person-answered notification opens the live call; its Join action
     * also joins, at once, so the join counts inside the Join_Window even
     * before the screen has drawn. A join that comes too late is ignored by
     * the call, and the live call shows how it ended.
     */
    private fun handleNotification(intent: Intent?) {
        if (!CallNotifications.opensLiveCall(intent)) return
        if (CallNotifications.joinsLiveCall(intent)) (application as OnHoldApplication).activeCall.host.value.join()
        // A real call's full-screen alert: show the live call over the lock screen and wake it.
        if (CallNotifications.isFullScreen(intent) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        openLiveCall.value = true
    }

    // Over the lock screen only for the alert that asked for it: once the app leaves, it asks for the unlock again.
    override fun onStop() {
        super.onStop()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(false)
            setTurnScreenOn(false)
        }
    }

    private companion object {
        /** The system splash's icon fades into the opening splash over this long. */
        const val SYSTEM_SPLASH_FADE_MS = 160L
    }
}
