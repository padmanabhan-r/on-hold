package site.hammerlimbo.onhold.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import site.hammerlimbo.onhold.R

/**
 * The weights the app uses, each an instance of the bundled Archivo variable
 * font (`res/font/archivo_variable.ttf`, licence in `assets/licenses/OFL.txt`).
 * A text style asks for one of these weights and gets that exact instance.
 */
private val ArchivoWeights = intArrayOf(400, 550, 600, 650, 700, 750, 800, 850, 880, 900)

val Archivo: FontFamily = FontFamily(
    ArchivoWeights.map { weight ->
        Font(
            resId = R.font.archivo_variable,
            weight = FontWeight(weight),
            variationSettings = FontVariation.Settings(FontVariation.weight(weight)),
        )
    },
)

/**
 * Archivo at 86% width, for the outcome words on the map (the web's
 * `font-stretch: 86%`), so "REFUND QUEUE" fits its disc. One weight only.
 */
val ArchivoCondensed: FontFamily = FontFamily(
    Font(
        resId = R.font.archivo_variable,
        weight = FontWeight(850),
        variationSettings = FontVariation.Settings(FontVariation.weight(850), FontVariation.width(86f)),
    ),
)

/** Tabular figures on every style, so a counting timer never changes width. */
private const val TABULAR = "tnum"

private val Base = TextStyle(
    fontFamily = Archivo,
    fontFeatureSettings = TABULAR,
)

private fun style(
    size: Int,
    weight: Int,
    lineHeight: Float,
    tracking: Float = 0f,
) = Base.copy(
    fontSize = size.sp,
    fontWeight = FontWeight(weight),
    lineHeight = lineHeight.em,
    letterSpacing = tracking.em,
)

/**
 * Material 3 roles on Archivo. Sizes are in sp, so type follows the system
 * font size. Section labels (labelMedium) and tags (labelSmall) are shown in
 * uppercase by the components that use them.
 */
val OnHoldTypography = Typography(
    // The start screen headline: displayLarge on a wide window, displayMedium on a phone.
    displayLarge = style(size = 56, weight = 880, lineHeight = 1.02f, tracking = -0.04f),
    displayMedium = style(size = 40, weight = 880, lineHeight = 1.05f, tracking = -0.04f),
    displaySmall = style(size = 36, weight = 900, lineHeight = 1.1f, tracking = -0.03f),
    // Screen titles on Saved and Plans.
    headlineLarge = style(size = 32, weight = 850, lineHeight = 1.1f, tracking = -0.03f),
    headlineMedium = style(size = 28, weight = 850, lineHeight = 1.15f, tracking = -0.025f),
    headlineSmall = style(size = 24, weight = 850, lineHeight = 1.2f, tracking = -0.02f),
    // Plan names, company names, card titles.
    titleLarge = style(size = 20, weight = 850, lineHeight = 1.25f, tracking = -0.02f),
    titleMedium = style(size = 17, weight = 750, lineHeight = 1.3f),
    titleSmall = style(size = 15, weight = 750, lineHeight = 1.3f),
    // Running copy and transcript lines; bodyLarge for ledes.
    bodyLarge = style(size = 17, weight = 400, lineHeight = 1.45f),
    bodyMedium = style(size = 15, weight = 400, lineHeight = 1.45f),
    bodySmall = style(size = 13, weight = 400, lineHeight = 1.4f),
    // Controls, section labels, tags.
    labelLarge = style(size = 16, weight = 750, lineHeight = 1.25f),
    labelMedium = style(size = 13, weight = 750, lineHeight = 1.3f, tracking = 0.06f),
    labelSmall = style(size = 11, weight = 750, lineHeight = 1.3f, tracking = 0.08f),
)

/** On Hold's own type roles, outside the Material scale. */
@Immutable
data class OnHoldType(
    /** The hold time on a phone. */
    val timer: TextStyle = style(size = 72, weight = 880, lineHeight = 1f, tracking = -0.045f),
    /** The hold time on a wide window. */
    val timerWide: TextStyle = style(size = 104, weight = 880, lineHeight = 1f, tracking = -0.045f),
    /** The hold time on a short phone. */
    val timerShort: TextStyle = style(size = 60, weight = 880, lineHeight = 1f, tracking = -0.045f),
    /** "A person answered" on the green panel. */
    val joinTitle: TextStyle = style(size = 36, weight = 900, lineHeight = 1.05f, tracking = -0.03f),
    /** The label of the Join button. */
    val join: TextStyle = style(size = 32, weight = 900, lineHeight = 1.05f, tracking = -0.02f),
    /** Text inside a map node, two lines at most. */
    val mapNode: TextStyle = style(size = 12, weight = 650, lineHeight = 1.25f),
    /** Outcome words on the map, shown in uppercase. */
    val mapOutcome: TextStyle = style(size = 13, weight = 850, lineHeight = 1.05f).copy(fontFamily = ArchivoCondensed),
    /** "Call start" on the map's start node. */
    val mapStart: TextStyle = style(size = 12, weight = 700, lineHeight = 1.25f),
    /** The short label of an option not taken. */
    val mapOption: TextStyle = style(size = 11, weight = 600, lineHeight = 1.2f),
    /** The key digit in a key badge. */
    val keyBadge: TextStyle = style(size = 12, weight = 800, lineHeight = 1f),
    /** The key digit on the line to an option not taken. */
    val optionKeyBadge: TextStyle = style(size = 11, weight = 700, lineHeight = 1f),
)

val LocalOnHoldType = staticCompositionLocalOf { OnHoldType() }
