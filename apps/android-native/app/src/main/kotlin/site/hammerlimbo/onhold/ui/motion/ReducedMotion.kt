// Reduced_Motion: the system's "Remove animations" setting, which sets the
// animator duration scale to 0. Every On Hold motion reads it here and shows
// its still frame instead (DESIGN.md, "Still frames"; Requirement 8.5).
package site.hammerlimbo.onhold.ui.motion

import android.content.ContentResolver
import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode

/** The house easing: a fast start that settles softly (DESIGN.md, "Motion grammar"). */
val HouseEasing: Easing = CubicBezierEasing(0.16f, 1f, 0.3f, 1f)

/** Control changes, in ms. */
const val CONTROL_MS = 160

/** The map frame's changes, in ms. */
const val MAP_FRAME_MS = 400

/**
 * Whether the system removes animations, provided once by OnHoldTheme, so a
 * control's small motions read it without each watching the setting.
 */
val LocalReducedMotion = compositionLocalOf { false }

/** True when [scale], the animator duration scale, removes animations. */
fun isReducedMotion(scale: Float): Boolean = scale == 0f

private fun readReducedMotion(resolver: ContentResolver): Boolean =
    isReducedMotion(Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f))

/**
 * True while the system removes animations. It follows the setting as it
 * changes, through one observer on that setting. In Android Studio's preview
 * it is false, so previews show motion.
 */
@Composable
fun rememberReducedMotion(): Boolean {
    if (LocalInspectionMode.current) return false
    val resolver = LocalContext.current.contentResolver
    var reduced by remember(resolver) { mutableStateOf(readReducedMotion(resolver)) }
    DisposableEffect(resolver) {
        val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
            override fun onChange(selfChange: Boolean) {
                reduced = readReducedMotion(resolver)
            }
        }
        resolver.registerContentObserver(
            Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE),
            false,
            observer,
        )
        // The setting may have changed between the first read and registering.
        reduced = readReducedMotion(resolver)
        onDispose { resolver.unregisterContentObserver(observer) }
    }
    return reduced
}
