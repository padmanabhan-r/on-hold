package site.hammerlimbo.onhold.ui.theme

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/**
 * The tokens of `apps/web/src/styles/tokens.css`, unchanged. Contrast figures
 * in the comments are measured against [Canvas] and re-checked by the
 * contrast unit test.
 */
object OnHoldColors {
    // The bench
    val Canvas = Color(0xFF1C1E21)
    val Grid = Color(0xFF26292D)
    val Panel = Color(0xFF212427)
    val Panel2 = Color(0xFF2A2D31)
    val Panel3 = Color(0xFF33373C)
    val Line = Color(0xFF3D4147)

    /** Decorative only: seams, stub outlines. */
    val Line2 = Color(0xFF50555C)

    /** Boundaries a person must find (3.4:1). */
    val Line3 = Color(0xFF6C7178)

    /** The seam's diagonal suture. */
    val Stitch = Color(0xFF5A5F66)

    // Text on the bench (14.3, 8.4, 5.9)
    val Text = Color(0xFFECEEEC)
    val Text2 = Color(0xFFB4B8BD)
    val Text3 = Color(0xFF959AA1)

    // Lit cards
    val Paper = Color(0xFFF4F5F1)
    val Ink = Color(0xFF1C1E21)
    val Ink2 = Color(0xFF474B51)

    // Signals
    val Green = Color(0xFF2FD16A)
    val GreenHover = Color(0xFF4DDC80)

    /** Secondary text on green (5.9:1). */
    val OnGreen2 = Color(0xFF123F24)
    val Amber = Color(0xFFF5A524)
    val Red = Color(0xFFFF7A6B)

    /** The destructive button's fill; white text on it is 5.1:1. */
    val RedDeep = Color(0xFFC43F31)
    val RedDeepPressed = Color(0xFFA8352A)
    val White = Color(0xFFFFFFFF)
}

/**
 * Green, amber and red, with their translucent forms. They live outside the
 * Material colour roles, so no Material component turns a signal colour by
 * accident (DESIGN.md, "Mapping to Material 3").
 */
@Immutable
data class OnHoldSignals(
    /** Live, and "a person answered". */
    val green: Color = OnHoldColors.Green,
    val greenSoft: Color = OnHoldColors.Green.copy(alpha = 0.16f),
    val greenGlow: Color = OnHoldColors.Green.copy(alpha = 0.38f),
    val greenEdge: Color = OnHoldColors.Green.copy(alpha = 0.55f),
    val onGreen: Color = OnHoldColors.Ink,
    val onGreen2: Color = OnHoldColors.OnGreen2,
    /** Working and holding. */
    val amber: Color = OnHoldColors.Amber,
    val amberSoft: Color = OnHoldColors.Amber.copy(alpha = 0.16f),
    val amberGlow: Color = OnHoldColors.Amber.copy(alpha = 0.55f),
    /** Ending and errors. */
    val red: Color = OnHoldColors.Red,
    val redDeep: Color = OnHoldColors.RedDeep,
    val redDeepPressed: Color = OnHoldColors.RedDeepPressed,
)

val LocalOnHoldSignals = staticCompositionLocalOf { OnHoldSignals() }

/**
 * The one static dark scheme. Material roles carry only the neutral world:
 * canvas, panels, text, paper and ink, lines, and red for errors.
 */
val OnHoldColorScheme: ColorScheme = darkColorScheme(
    primary = OnHoldColors.Paper,
    onPrimary = OnHoldColors.Ink,
    primaryContainer = OnHoldColors.Panel3,
    onPrimaryContainer = OnHoldColors.Text,
    inversePrimary = OnHoldColors.Ink,
    secondary = OnHoldColors.Text2,
    onSecondary = OnHoldColors.Ink,
    secondaryContainer = OnHoldColors.Panel3,
    onSecondaryContainer = OnHoldColors.Text,
    tertiary = OnHoldColors.Text2,
    onTertiary = OnHoldColors.Ink,
    tertiaryContainer = OnHoldColors.Panel3,
    onTertiaryContainer = OnHoldColors.Text,
    background = OnHoldColors.Canvas,
    onBackground = OnHoldColors.Text,
    surface = OnHoldColors.Canvas,
    onSurface = OnHoldColors.Text,
    surfaceVariant = OnHoldColors.Panel2,
    onSurfaceVariant = OnHoldColors.Text2,
    surfaceTint = Color.Transparent,
    inverseSurface = OnHoldColors.Paper,
    inverseOnSurface = OnHoldColors.Ink,
    error = OnHoldColors.Red,
    onError = OnHoldColors.Ink,
    errorContainer = OnHoldColors.RedDeep,
    onErrorContainer = OnHoldColors.White,
    outline = OnHoldColors.Line3,
    outlineVariant = OnHoldColors.Line,
    scrim = OnHoldColors.Canvas,
    surfaceBright = OnHoldColors.Panel3,
    surfaceDim = OnHoldColors.Canvas,
    surfaceContainerLowest = OnHoldColors.Canvas,
    surfaceContainerLow = OnHoldColors.Panel,
    surfaceContainer = OnHoldColors.Panel2,
    surfaceContainerHigh = OnHoldColors.Panel3,
    surfaceContainerHighest = OnHoldColors.Panel3,
)
