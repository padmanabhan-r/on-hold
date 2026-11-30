// The hold music, drawn beside the hold timer (HoldTimer.tsx and app.css
// `.wave`): eighteen 3 dp amber bars that breathe between 25% and 100% of
// their height over 1.7 s, each on its own delay. It keeps its room when no
// music plays but draws nothing. Under Reduced_Motion the bars stand still at
// their resting heights.
package site.hammerlimbo.onhold.ui.live

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.isActive
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

object Wave {
    /** Bar heights of the still waveform, as fractions of its height. */
    val BARS = floatArrayOf(0.35f, 0.6f, 0.9f, 0.5f, 0.75f, 1f, 0.55f, 0.8f, 0.4f, 0.7f, 0.95f, 0.45f, 0.65f, 0.3f, 0.85f, 0.5f, 0.7f, 0.4f)

    /** The order the bars move in: bar i starts ORDER[i] × 0.13 s into its cycle. */
    private val ORDER = intArrayOf(3, 7, 1, 11, 5, 14, 9, 0, 16, 4, 12, 2, 8, 15, 6, 13, 10, 17)
    private const val HALF_CYCLE_S = 1.7f
    private const val STAGGER_S = 0.13f
    private const val LOW = 0.25f

    /**
     * Bar [index]'s scale at [seconds] since the loop began: the CSS
     * `ease-in-out infinite alternate` from 0.25 to 1, started early by its delay.
     */
    fun scale(index: Int, seconds: Float): Float {
        val t = (seconds + ORDER[index] * STAGGER_S) / HALF_CYCLE_S
        val phase = ((t % 2f) + 2f) % 2f
        val p = if (phase < 1f) phase else 2f - phase
        return LOW + (1f - LOW) * easeInOut(p)
    }

    /** CSS `ease-in-out`, cubic-bezier(0.42, 0, 0.58, 1), closely: a smoothstep. */
    private fun easeInOut(p: Float): Float = p * p * (3f - 2f * p)
}

/** The waveform, drawn only while [playing]; [still] holds the bars at rest. Decorative for TalkBack. */
@Composable
fun Waveform(playing: Boolean, still: Boolean, modifier: Modifier = Modifier) {
    val amber = OnHoldTheme.signals.amber
    val seconds = remember { mutableFloatStateOf(0f) }
    LaunchedEffect(playing, still) {
        if (!playing || still) return@LaunchedEffect
        val start = withFrameNanos { it }
        while (isActive) {
            withFrameNanos { seconds.floatValue = (it - start) / 1_000_000_000f }
        }
    }
    Canvas(modifier.size(width = 105.dp, height = 44.dp).clearAndSetSemantics { }) {
        if (!playing) return@Canvas
        val bar = 3.dp.toPx()
        val gap = 3.dp.toPx()
        val radius = CornerRadius(2.dp.toPx())
        val t = seconds.floatValue
        for (i in Wave.BARS.indices) {
            val full = size.height * Wave.BARS[i]
            val h = if (still) full else full * Wave.scale(i, t)
            val x = i * (bar + gap)
            drawRoundRect(amber, Offset(x, (size.height - h) / 2f), Size(bar, h), radius)
        }
    }
}
