package site.hammerlimbo.onhold

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.viewmodel.compose.viewModel
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme
import site.hammerlimbo.onhold.ui.theme.benchGrid

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        // Dark only: light status and navigation bar icons on the bench.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        setContent {
            // The call screens (tasks 3 and 4) read this ViewModel. Created
            // now so the app-scoped session and its demo assets load at launch.
            viewModel<CallViewModel>(factory = CallViewModel.Factory)
            OnHoldTheme { Bench() }
        }
    }
}

/** Placeholder surface: the bench and its grid drawn edge to edge, under the system bars. */
@Composable
private fun Bench() {
    Box(Modifier.fillMaxSize().benchGrid())
}
