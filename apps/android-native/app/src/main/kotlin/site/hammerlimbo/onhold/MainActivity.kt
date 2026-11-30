package site.hammerlimbo.onhold

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.compose.runtime.mutableStateOf
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.viewmodel.compose.viewModel
import site.hammerlimbo.onhold.call.CallNotifications
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.ui.OnHoldApp
import site.hammerlimbo.onhold.ui.appWindow
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

class MainActivity : ComponentActivity() {
    /** Set when a call notification was tapped; cleared once the live call is open. */
    private val openLiveCall = mutableStateOf(false)

    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        // Dark only: light status and navigation bar icons on the bench.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        // After a recreation the back stack is restored, so the tap was already handled.
        if (savedInstanceState == null) handleNotification(intent)
        setContent {
            // Activity-scoped: a thin reader of the app's CallSession, which owns the call.
            val callViewModel = viewModel<CallViewModel>(factory = CallViewModel.Factory)
            val sizeClass = calculateWindowSizeClass(this)
            OnHoldTheme {
                OnHoldApp(
                    window = appWindow(sizeClass.widthSizeClass, sizeClass.heightSizeClass),
                    callViewModel = callViewModel,
                    openLiveCall = openLiveCall.value,
                    onLiveCallOpened = { openLiveCall.value = false },
                )
            }
        }
    }

    // A notification tapped while the activity is running (SINGLE_TOP | CLEAR_TOP).
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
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
        if (CallNotifications.joinsLiveCall(intent)) (application as OnHoldApplication).callSession.join()
        openLiveCall.value = true
    }
}
