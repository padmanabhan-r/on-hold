package site.hammerlimbo.onhold.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import site.hammerlimbo.onhold.ui.motion.LocalReducedMotion
import site.hammerlimbo.onhold.ui.motion.rememberReducedMotion

/**
 * On Hold's theme: one static dark Material 3 scheme (no light scheme, no
 * Dynamic Color), Archivo type and the house shapes, plus the signal colours
 * and On Hold's own type roles as composition locals.
 */
@Composable
fun OnHoldTheme(content: @Composable () -> Unit) {
    CompositionLocalProvider(
        LocalOnHoldSignals provides OnHoldSignals(),
        LocalOnHoldType provides OnHoldType(),
        // Read once for the whole app: every control's press and every small motion checks it.
        LocalReducedMotion provides rememberReducedMotion(),
    ) {
        MaterialTheme(
            colorScheme = OnHoldColorScheme,
            typography = OnHoldTypography,
            shapes = OnHoldShapes,
            content = content,
        )
    }
}

/** Reads On Hold's own theme values, as `MaterialTheme` does for Material's. */
object OnHoldTheme {
    /** Green, amber and red. Only On Hold's own components use these. */
    val signals: OnHoldSignals
        @Composable @ReadOnlyComposable
        get() = LocalOnHoldSignals.current

    /** The timer, join title and map type roles. */
    val type: OnHoldType
        @Composable @ReadOnlyComposable
        get() = LocalOnHoldType.current
}
