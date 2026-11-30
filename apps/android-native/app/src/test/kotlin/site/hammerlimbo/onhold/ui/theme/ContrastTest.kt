package site.hammerlimbo.onhold.ui.theme

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * WCAG 2.x contrast for every text and background pair the theme defines
 * (Requirement 8.4). Normal text needs 4.5:1. The one 3:1 pair is the
 * non-text boundary that DESIGN.md names ("Line ladder", "The Visible
 * Boundary Rule").
 */
class ContrastTest {

    private enum class Use(val minimum: Double) {
        Text(4.5),
        NonText(3.0),
    }

    private data class ColorPair(val name: String, val foreground: Color, val background: Color, val use: Use)

    private val c = OnHoldColors
    private val s = OnHoldSignals()
    private val scheme = OnHoldColorScheme

    private val benches = listOf(
        "canvas" to c.Canvas,
        "panel" to c.Panel,
        "panel-2" to c.Panel2,
        "panel-3" to c.Panel3,
    )

    /** Text tokens and signal colours used as text on the bench and its panels. */
    private val textOnBench: List<ColorPair> = buildList {
        val texts = listOf(
            "text" to c.Text,
            "text-2" to c.Text2,
            "text-3" to c.Text3,
            "paper (timer)" to c.Paper,
            "green (live label)" to s.green,
            "amber (tags)" to s.amber,
            "red (error text)" to s.red,
        )
        for ((textName, text) in texts) {
            for ((benchName, bench) in benches) {
                // Disabled controls only (DESIGN.md, "Disabled controls"):
                // measured separately in text3OnPanel3IsBelowAaAndDisabledOnly.
                if (text == c.Text3 && bench == c.Panel3) continue
                add(ColorPair("$textName on $benchName", text, bench, Use.Text))
            }
        }
    }

    /** Text on lit and signal fills. */
    private val textOnFills = listOf(
        ColorPair("ink on paper (lit card, primary button)", c.Ink, c.Paper, Use.Text),
        ColorPair("ink-2 on paper (dates on lit cards)", c.Ink2, c.Paper, Use.Text),
        ColorPair("on-green on green (join panel, demo slab)", s.onGreen, s.green, Use.Text),
        ColorPair("on-green-2 on green (secondary text on green)", s.onGreen2, s.green, Use.Text),
        ColorPair("on-green on green-hover", s.onGreen, c.GreenHover, Use.Text),
        ColorPair("white on red-deep (destructive button)", c.White, s.redDeep, Use.Text),
        ColorPair("white on red-deep-pressed", c.White, s.redDeepPressed, Use.Text),
        ColorPair("text on green-soft over canvas (selected chip)", c.Text, over(s.greenSoft, c.Canvas), Use.Text),
        ColorPair("text-2 on green-soft over canvas (chip tag)", c.Text2, over(s.greenSoft, c.Canvas), Use.Text),
        ColorPair("text on amber-soft over canvas (chosen option)", c.Text, over(s.amberSoft, c.Canvas), Use.Text),
    )

    /** Material's on-X / X roles, and on-surface text on every surface container. */
    private val materialRoles: List<ColorPair> = buildList {
        add(ColorPair("onPrimary / primary", scheme.onPrimary, scheme.primary, Use.Text))
        add(ColorPair("onPrimaryContainer / primaryContainer", scheme.onPrimaryContainer, scheme.primaryContainer, Use.Text))
        add(ColorPair("onSecondary / secondary", scheme.onSecondary, scheme.secondary, Use.Text))
        add(ColorPair("onSecondaryContainer / secondaryContainer", scheme.onSecondaryContainer, scheme.secondaryContainer, Use.Text))
        add(ColorPair("onTertiary / tertiary", scheme.onTertiary, scheme.tertiary, Use.Text))
        add(ColorPair("onTertiaryContainer / tertiaryContainer", scheme.onTertiaryContainer, scheme.tertiaryContainer, Use.Text))
        add(ColorPair("onBackground / background", scheme.onBackground, scheme.background, Use.Text))
        add(ColorPair("inverseOnSurface / inverseSurface", scheme.inverseOnSurface, scheme.inverseSurface, Use.Text))
        add(ColorPair("onError / error", scheme.onError, scheme.error, Use.Text))
        add(ColorPair("onErrorContainer / errorContainer", scheme.onErrorContainer, scheme.errorContainer, Use.Text))
        add(ColorPair("error / surface (error text)", scheme.error, scheme.surface, Use.Text))
        add(ColorPair("primary / surface (paper text and text buttons)", scheme.primary, scheme.surface, Use.Text))
        val surfaces = listOf(
            "surface" to scheme.surface,
            "surfaceVariant" to scheme.surfaceVariant,
            "surfaceDim" to scheme.surfaceDim,
            "surfaceBright" to scheme.surfaceBright,
            "surfaceContainerLowest" to scheme.surfaceContainerLowest,
            "surfaceContainerLow" to scheme.surfaceContainerLow,
            "surfaceContainer" to scheme.surfaceContainer,
            "surfaceContainerHigh" to scheme.surfaceContainerHigh,
            "surfaceContainerHighest" to scheme.surfaceContainerHighest,
        )
        for ((name, surface) in surfaces) {
            add(ColorPair("onSurface / $name", scheme.onSurface, surface, Use.Text))
            add(ColorPair("onSurfaceVariant / $name", scheme.onSurfaceVariant, surface, Use.Text))
        }
    }

    /**
     * Non-text, 3:1. DESIGN.md: line-3 is for "any boundary a person must
     * find (map lines not taken, field edges)", both drawn on the canvas.
     */
    private val nonText = listOf(
        ColorPair("line-3 on canvas (non-text: map lines not taken, field edges)", c.Line3, c.Canvas, Use.NonText),
    )

    @Test
    fun formulaMatchesWcagReferencePoints() {
        assertEquals(21.0, contrast(Color.White, Color.Black), 0.001)
        assertEquals(1.0, contrast(c.Canvas, c.Canvas), 0.001)
        // The web's published figures for the text ladder on the canvas.
        assertEquals(14.3, contrast(c.Text, c.Canvas), 0.05)
        assertEquals(8.4, contrast(c.Text2, c.Canvas), 0.05)
        assertEquals(5.9, contrast(c.Text3, c.Canvas), 0.05)
    }

    @Test
    fun everyTextPairMeetsAa() = assertAll(textOnBench + textOnFills + materialRoles)

    @Test
    fun everyNamedNonTextPairMeetsThreeToOne() = assertAll(nonText)

    /**
     * text-3 on panel-3 is 4.23:1, below AA for text. DESIGN.md ("Panel
     * ladder", "Disabled controls") allows it only on disabled controls, which
     * WCAG 1.4.3 exempts, and never for anything enabled or readable. This
     * test pins the figure so the pair is never mistaken for readable text; it
     * asserts nothing else.
     */
    @Test
    fun text3OnPanel3IsBelowAaAndDisabledOnly() {
        val ratio = contrast(c.Text3, c.Panel3)
        println("EXEMPT  %5.2f:1  text-3 on panel-3 (disabled controls only, WCAG 1.4.3)".format(ratio))
        assertTrue(ratio < Use.Text.minimum)
    }

    private fun assertAll(pairs: List<ColorPair>) {
        val failures = mutableListOf<String>()
        for (pair in pairs) {
            val ratio = contrast(pair.foreground, pair.background)
            val ok = ratio >= pair.use.minimum
            println("%s  %5.2f:1  (needs %.1f)  %s".format(if (ok) "PASS" else "FAIL", ratio, pair.use.minimum, pair.name))
            if (!ok) failures += "%s: %.2f:1, needs %.1f:1".format(pair.name, ratio, pair.use.minimum)
        }
        assertTrue("Below WCAG AA:\n" + failures.joinToString("\n"), failures.isEmpty())
    }

    private companion object {
        /** WCAG 2.x relative luminance of an opaque sRGB colour. */
        fun luminance(color: Color): Double {
            fun channel(v: Float): Double {
                val x = v.toDouble()
                return if (x <= 0.04045) x / 12.92 else ((x + 0.055) / 1.055).pow(2.4)
            }
            return 0.2126 * channel(color.red) + 0.7152 * channel(color.green) + 0.0722 * channel(color.blue)
        }

        fun contrast(a: Color, b: Color): Double {
            require(a.alpha == 1f && b.alpha == 1f) { "Composite translucent colours with over() first" }
            val la = luminance(a)
            val lb = luminance(b)
            return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
        }

        /** A translucent colour painted over an opaque one, in sRGB, as a browser does. */
        fun over(top: Color, bottom: Color): Color {
            val a = top.alpha
            return Color(
                red = top.red * a + bottom.red * (1 - a),
                green = top.green * a + bottom.green * (1 - a),
                blue = top.blue * a + bottom.blue * (1 - a),
                alpha = 1f,
            )
        }
    }
}
