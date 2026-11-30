// The Android 13+ notification permission, asked on the first tap of the demo
// card (Requirement 6.4). Whatever the answer, the call starts (6.5). Only the
// request lives here; the notification itself is posted by the call's
// foreground service (task 4.5).
package site.hammerlimbo.onhold.ui.start

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.lifecycle.compose.LifecycleResumeEffect

/** Where the notification permission stands. */
enum class NotificationAccess {
    /** Android 12 and lower: notifications need no runtime permission. */
    NotNeeded,

    /** Android 13+, never asked: the first card tap asks. */
    NotAsked,
    Granted,

    /** Asked and refused (once or for good); the call still runs, and "Turn on" opens settings. */
    Denied,
}

/** Pure: the [NotificationAccess] for an API level, the permission's grant and whether it was asked. */
fun notificationAccess(sdkInt: Int, granted: Boolean, asked: Boolean): NotificationAccess = when {
    sdkInt < Build.VERSION_CODES.TIRAMISU -> NotificationAccess.NotNeeded
    granted -> NotificationAccess.Granted
    asked -> NotificationAccess.Denied
    else -> NotificationAccess.NotAsked
}

@Stable
class NotificationPermissionState internal constructor(
    access: NotificationAccess,
    private val launch: () -> Unit,
) {
    var access: NotificationAccess by mutableStateOf(access)
        internal set

    /** True when the next demo call should first show the system dialog. */
    val shouldAsk: Boolean get() = access == NotificationAccess.NotAsked

    /** Shows the system dialog; the `onAnswered` given to [rememberNotificationPermission] runs when it closes. */
    fun request() = launch()
}

private const val PREFS = "on_hold"
private const val ASKED_KEY = "notifications_asked"

private fun readAccess(context: Context): NotificationAccess {
    val sdk = Build.VERSION.SDK_INT
    val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
    } else {
        true
    }
    val asked = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(ASKED_KEY, false)
    return notificationAccess(sdk, granted, asked)
}

/**
 * The permission's state, re-read each time the screen resumes (the user may
 * have changed it in settings). [onAnswered] runs once the system dialog
 * closes, whatever the answer, also after the activity was recreated behind
 * the dialog.
 */
@Composable
fun rememberNotificationPermission(onAnswered: () -> Unit): NotificationPermissionState {
    val context = LocalContext.current
    val answered by rememberUpdatedState(onAnswered)
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { putBoolean(ASKED_KEY, true) }
        answered()
    }
    val state = remember(context) {
        NotificationPermissionState(readAccess(context)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }
    LifecycleResumeEffect(state) {
        state.access = readAccess(context)
        onPauseOrDispose { }
    }
    return state
}

/** Opens this app's notification settings, or its app details where that screen is missing. */
fun openNotificationSettings(context: Context) {
    val settings = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
        .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
    try {
        context.startActivity(settings)
    } catch (_: ActivityNotFoundException) {
        context.startActivity(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)),
        )
    }
}
