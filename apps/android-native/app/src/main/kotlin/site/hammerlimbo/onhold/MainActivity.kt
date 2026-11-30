package site.hammerlimbo.onhold

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.viewmodel.compose.viewModel
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.ui.OnHoldApp
import site.hammerlimbo.onhold.ui.appWindow
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

class MainActivity : ComponentActivity() {
    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        // Dark only: light status and navigation bar icons on the bench.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        setContent {
            // Activity-scoped: a thin reader of the app's CallSession, which owns the call.
            val callViewModel = viewModel<CallViewModel>(factory = CallViewModel.Factory)
            val sizeClass = calculateWindowSizeClass(this)
            OnHoldTheme {
                OnHoldApp(appWindow(sizeClass.widthSizeClass, sizeClass.heightSizeClass), callViewModel)
            }
        }
    }
}
