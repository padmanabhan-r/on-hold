// The opening splash, the web's (Splash.tsx, splash.css) drawn in Compose:
// what On Hold does, in one motion of 2.8 s. A line runs from your phone to
// their robot; On Hold's green-eyed robot pops in between, two key ticks fly
// down onto their keypad and the amber hold ring turns once; then the line
// turns green and races on to a person in a headset, the wordmark settles,
// and the splash fades onto the start screen, which is ready beneath it.
//
// It follows the system's still splash (the SplashScreen API's icon on the
// same graphite bench), so the two read as one screen. It plays on every
// launch, never loops, and a tap skips it. With the system's animations
// removed the final frame shows at once, for a moment. No captions, no sound;
// TalkBack hears one sentence. Its clock is its own frame time, so a slower
// system animation scale never stretches it past 2.8 s.
package site.hammerlimbo.onhold.ui.splash

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.ui.motion.HouseEasing
import site.hammerlimbo.onhold.ui.theme.Archivo
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.benchGrid
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** The whole motion, the fade included: never more than 3 s. */
const val SPLASH_MS = 2_800L

/** How long the still final frame shows when the system's animations are removed. */
const val SPLASH_STILL_MS = 1_000L

/**
 * The splash over the app. [onDone] runs once, when it has played, been
 * tapped, or (with [reducedMotion]) shown its still frame for a moment.
 */
@Composable
fun OpeningSplash(reducedMotion: Boolean, onDone: () -> Unit, modifier: Modifier = Modifier) {
    val done by rememberUpdatedState(onDone)
    val progress = remember { mutableFloatStateOf(if (reducedMotion) 1f else 0f) }
    LaunchedEffect(reducedMotion) {
        if (reducedMotion) {
            progress.floatValue = 1f
            delay(SPLASH_STILL_MS)
        } else {
            val start = withFrameMillis { it }
            while (progress.floatValue < 1f) {
                withFrameMillis { now -> progress.floatValue = ((now - start).toFloat() / SPLASH_MS).coerceIn(0f, 1f) }
            }
        }
        done()
    }
    val description = stringResource(R.string.splash_description)
    Box(
        modifier
            .fillMaxSize()
            .graphicsLayer { alpha = SplashTimeline.screenAlpha(progress.floatValue, reducedMotion) }
            .benchGrid()
            // A tap ends the splash and nothing else.
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { done() }
            .clearAndSetSemantics { contentDescription = description },
        contentAlignment = Alignment.Center,
    ) {
        BoxWithConstraints(Modifier.graphicsLayer { alpha = SplashTimeline.stageAlpha(progress.floatValue, reducedMotion) }) {
            val sceneWidth = minOf(maxWidth * 0.92f, 620.dp)
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Scene(progress = { progress.floatValue }, modifier = Modifier.width(sceneWidth).aspectRatio(400f / 120f))
                Wordmark(progress = { progress.floatValue }, fontSize = if (sceneWidth < 400.dp) 32f else 44f)
            }
        }
    }
}

/** "On Hold" with its green light, rising into place. */
@Composable
private fun Wordmark(progress: () -> Float, fontSize: Float) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy((fontSize * 0.32f).dp),
        modifier = Modifier.graphicsLayer {
            val word = SplashTimeline.word(progress())
            alpha = word
            translationY = (1f - word) * 10.dp.toPx()
        },
    ) {
        Box(Modifier.size((fontSize * 0.3f).dp).clip(CircleShape).background(OnHoldColors.Green))
        Text(
            text = stringResource(R.string.brand),
            style = TextStyle(
                fontFamily = Archivo,
                fontWeight = FontWeight(880),
                fontSize = fontSize.sp,
                lineHeight = 1.em,
                letterSpacing = (-0.035).em,
            ),
            color = OnHoldColors.Text,
        )
    }
}

/** The scene, in the web's SVG units (viewBox 0 40 400 120), scaled to the width given. */
@Composable
private fun Scene(progress: () -> Float, modifier: Modifier = Modifier) {
    val measurer = rememberTextMeasurer()
    val tickStyle = TextStyle(fontFamily = Archivo, fontWeight = FontWeight(800), fontSize = 9.5.sp, color = OnHoldColors.Ink)
    Canvas(modifier) {
        val unit = size.width / 400f
        val p = progress()
        withTransform({
            scale(unit, unit, Offset.Zero)
            translate(0f, -40f)
        }) {
            drawScene(p) { label, center, scale ->
                // 9.5 SVG units, in this scaled drawing's own units.
                val layout = measurer.measure(label, tickStyle.copy(fontSize = (9.5f * scale).toSp()))
                drawText(layout, topLeft = Offset(center.x - layout.size.width / 2f, center.y - layout.size.height / 2f))
            }
        }
    }
}

private val Wire = OnHoldColors.Text2
private val Live = OnHoldColors.Green
private val Amber = OnHoldColors.Amber

/**
 * Draws the scene at [p] (0 to 1 of [SPLASH_MS]) in SVG units. [label]
 * draws a key tick's digit centred on a point, at a scale.
 */
private fun DrawScope.drawScene(p: Float, label: DrawScope.(String, Offset, Float) -> Unit) {
    val t = SplashTimeline
    // The grey wire to their robot, drawn first.
    val wire = t.wire(p)
    if (wire.alpha > 0f) {
        drawLine(Wire, Offset(60f, 98f), Offset(60f + 166f * wire.drawn, 98f), strokeWidth = 3f, cap = StrokeCap.Round, alpha = wire.alpha)
    }
    // The live green line, through to the person, and the bright racer on it.
    val live = t.live(p)
    if (live.alpha > 0f && live.drawn > 0f) {
        drawLine(Live, Offset(60f, 98f), Offset(60f + 280f * live.drawn, 98f), strokeWidth = 3.5f, cap = StrokeCap.Round, alpha = live.alpha)
    }
    val racer = t.racer(p)
    if (racer.alpha > 0f) {
        val head = 60f + 280f * racer.drawn
        drawLine(OnHoldColors.Paper, Offset((head - 26f).coerceAtLeast(60f), 98f), Offset(head, 98f), strokeWidth = 4f, cap = StrokeCap.Round, alpha = racer.alpha)
    }

    // Your phone.
    drawRoundRect(OnHoldColors.Panel2, Offset(26f, 66f), Size(34f, 62f), CornerRadius(7f))
    drawRoundRect(OnHoldColors.Text, Offset(26f, 66f), Size(34f, 62f), CornerRadius(7f), style = Stroke(2.5f))
    drawRoundRect(OnHoldColors.Panel3, Offset(31f, 74f), Size(24f, 42f), CornerRadius(2f))
    drawLine(OnHoldColors.Text, Offset(39f, 122f), Offset(47f, 122f), strokeWidth = 2.5f, cap = StrokeCap.Round)

    // Their robot: a boxy face with a dim keypad; the keys pressed stay lit.
    val theirs = t.theirs(p)
    if (theirs > 0f) {
        val dim = OnHoldColors.Text3
        drawLine(dim, Offset(250f, 74f), Offset(250f, 66f), strokeWidth = 2.5f, cap = StrokeCap.Square, alpha = theirs)
        drawRoundRect(OnHoldColors.Panel, Offset(226f, 74f), Size(48f, 40f), CornerRadius(4f), alpha = theirs)
        drawRoundRect(dim, Offset(226f, 74f), Size(48f, 40f), CornerRadius(4f), style = Stroke(2.5f), alpha = theirs)
        drawRect(dim, Offset(236f, 86f), Size(8f, 8f), alpha = theirs)
        drawRect(dim, Offset(256f, 86f), Size(8f, 8f), alpha = theirs)
        drawLine(dim, Offset(240f, 104f), Offset(260f, 104f), strokeWidth = 2.5f, cap = StrokeCap.Square, alpha = theirs)
        drawLine(dim, Offset(240f, 108f), Offset(260f, 108f), strokeWidth = 2.5f, cap = StrokeCap.Square, alpha = theirs)
        val keys = listOf(234f to 119f, 246f to 119f, 258f to 119f, 234f to 129f, 246f to 129f, 258f to 129f)
        for ((index, key) in keys.withIndex()) {
            val lit = (index == 0 && t.key1Lit(p)) || (index == 1 && t.key2Lit(p))
            val topLeft = Offset(key.first, key.second)
            drawRoundRect(if (lit) Amber else OnHoldColors.Panel2, topLeft, Size(8f, 7f), CornerRadius(1.5f), alpha = theirs)
            drawRoundRect(if (lit) Amber else OnHoldColors.Line3, topLeft, Size(8f, 7f), CornerRadius(1.5f), style = Stroke(1.2f), alpha = theirs)
        }
    }

    // The amber hold ring, one light running once around.
    val ring = t.ring(p)
    if (ring > 0f) {
        for (i in 0 until 12) {
            val angle = (i / 12.0) * PI * 2 - PI / 2
            val center = Offset((250 + 47 * cos(angle)).toFloat(), (104 + 47 * sin(angle)).toFloat())
            val light = t.chase(p, i)
            drawCircle(Amber, 2.8f, center, alpha = ring * light)
            drawCircle(OnHoldColors.Canvas, 2.8f, center, style = Stroke(1.2f), alpha = ring * light)
        }
    }

    // The key ticks, as the map's key badges, flying from On Hold's robot onto their keys.
    for ((digit, tick) in listOf("2" to t.tick2(p), "1" to t.tick1(p))) {
        if (tick.alpha <= 0f) continue
        val center = Offset(178f + tick.dx, 98f + tick.dy)
        drawCircle(Amber, 7f * tick.scale, center, alpha = tick.alpha)
        if (tick.alpha > 0.5f) label(digit, center, tick.scale)
    }

    // On Hold's robot, green-eyed, popping in between.
    val ours = t.ours(p)
    if (ours.alpha > 0f) {
        scale(ours.scale, ours.scale, pivot = Offset(150f, 91f)) {
            drawLine(OnHoldColors.Text, Offset(150f, 80f), Offset(150f, 72f), strokeWidth = 2.5f, cap = StrokeCap.Round, alpha = ours.alpha)
            drawCircle(Live, 3.2f, Offset(150f, 69f), alpha = ours.alpha)
            drawRoundRect(OnHoldColors.Panel3, Offset(128f, 80f), Size(44f, 36f), CornerRadius(13f), alpha = ours.alpha)
            drawRoundRect(OnHoldColors.Text, Offset(128f, 80f), Size(44f, 36f), CornerRadius(13f), style = Stroke(3f), alpha = ours.alpha)
            drawCircle(Live, 4f, Offset(141f, 96f), alpha = ours.alpha)
            drawCircle(Live, 4f, Offset(159f, 96f), alpha = ours.alpha)
            drawLine(OnHoldColors.Text, Offset(144f, 106f), Offset(156f, 106f), strokeWidth = 2.5f, cap = StrokeCap.Round, alpha = ours.alpha)
        }
    }

    // A person in a headset: a silhouette, no face.
    val person = t.person(p)
    if (person.alpha > 0f) {
        scale(person.scale, person.scale, pivot = Offset(360f, 102f)) {
            drawCircle(Live, 11f, Offset(360f, 90f), alpha = person.alpha)
            val body = Path().apply {
                moveTo(340f, 128f)
                cubicTo(340f, 115f, 349f, 108f, 360f, 108f)
                cubicTo(371f, 108f, 380f, 115f, 380f, 128f)
                close()
            }
            drawPath(body, Live, alpha = person.alpha)
            val band = Path().apply {
                moveTo(346f, 90f)
                cubicTo(346f, 82.3f, 352.3f, 76f, 360f, 76f)
                cubicTo(367.7f, 76f, 374f, 82.3f, 374f, 90f)
            }
            drawPath(band, OnHoldColors.Paper, alpha = person.alpha, style = Stroke(2.5f, cap = StrokeCap.Round))
            drawRoundRect(OnHoldColors.Paper, Offset(343f, 86f), Size(5f, 10f), CornerRadius(2f), alpha = person.alpha)
            drawRoundRect(OnHoldColors.Paper, Offset(372f, 86f), Size(5f, 10f), CornerRadius(2f), alpha = person.alpha)
            val mic = Path().apply {
                moveTo(345f, 96f)
                cubicTo(345f, 103f, 349f, 106f, 355f, 106f)
            }
            drawPath(mic, OnHoldColors.Paper, alpha = person.alpha, style = Stroke(2.5f, cap = StrokeCap.Round))
        }
    }
}

/** A drawn line: how much of it is drawn (0 to 1) and its opacity. */
data class LineState(val drawn: Float, val alpha: Float)

/** A part that pops or flies: opacity, scale and offset in SVG units. */
data class PartState(val alpha: Float, val scale: Float, val dx: Float = 0f, val dy: Float = 0f)

/**
 * The web splash's keyframes (splash.css), as functions of the progress p,
 * 0 to 1 over 2.8 s (1% = 28 ms). At p = 1 each returns the final frame,
 * which is also the still frame. Pure, so it is unit-tested.
 */
object SplashTimeline {
    private val EaseOut: Easing = HouseEasing
    private val Fly: Easing = CubicBezierEasing(0.5f, 0f, 0.7f, 1f)

    /** 0 to 1 as p runs from [from] to [to] (percentages), eased. */
    private fun span(p: Float, from: Float, to: Float, easing: Easing? = null): Float {
        val raw = ((p * 100f - from) / (to - from)).coerceIn(0f, 1f)
        return easing?.transform(raw) ?: raw
    }

    private fun lerp(a: Float, b: Float, f: Float) = a + (b - a) * f

    fun screenAlpha(p: Float, still: Boolean): Float = if (still) 1f else 1f - span(p, 89.29f, 100f)

    fun stageAlpha(p: Float, still: Boolean): Float = if (still) 1f else 1f - span(p, 89.29f, 97.14f)

    fun wire(p: Float) = LineState(
        drawn = span(p, 0f, 21.43f),
        alpha = if (p * 100f < 61.43f) 1f else 1f - span(p, 61.43f, 62.86f),
    )

    fun live(p: Float) = LineState(
        drawn = span(p, 57.5f, 71.43f),
        alpha = span(p, 57.14f, 57.5f),
    )

    fun racer(p: Float): LineState {
        val alpha = if (p * 100f < 71.43f) span(p, 57.14f, 58.57f) else 1f - span(p, 71.43f, 74.29f)
        return LineState(drawn = lerp(26f / 280f, 1f, span(p, 57.14f, 74.29f)), alpha = alpha)
    }

    fun theirs(p: Float): Float = span(p, 0f, 8.93f, EaseOut)

    fun key2Lit(p: Float): Boolean = p * 100f >= 39.64f

    fun key1Lit(p: Float): Boolean = p * 100f >= 50.36f

    fun ring(p: Float): Float = if (p * 100f < 55.71f) span(p, 37.5f, 39.64f) else 1f - span(p, 55.71f, 58.57f)

    /** Light [i] of 12: 25% at rest, full as the chase passes it, 33 ms after the one before. */
    fun chase(p: Float, i: Int): Float {
        val shifted = p - i * 33f / SPLASH_MS
        return if (shifted * 100f < 41.96f) lerp(0.25f, 1f, span(shifted, 41.07f, 41.96f)) else lerp(1f, 0.25f, span(shifted, 41.96f, 46.07f))
    }

    /** A key tick: appears at the robot, flies to its key by ([toX], 24.5), then fades as it lands. */
    private fun tick(p: Float, appear: Float, shown: Float, landed: Float, gone: Float, toX: Float): PartState {
        val pct = p * 100f
        return when {
            pct < appear -> PartState(0f, 0.6f)
            pct < shown -> span(p, appear, shown, Fly).let { PartState(it, lerp(0.6f, 1f, it)) }
            pct < landed -> span(p, shown, landed, Fly).let { PartState(1f, lerp(1f, 0.75f, it), toX * it, 24.5f * it) }
            else -> span(p, landed, gone, Fly).let { PartState(1f - it, lerp(0.75f, 0.5f, it), toX, 24.5f) }
        }
    }

    fun tick2(p: Float) = tick(p, 30.36f, 32.14f, 39.29f, 41.43f, 72f)

    fun tick1(p: Float) = tick(p, 41.07f, 42.86f, 50f, 52.14f, 60f)

    /** A pop: hidden, then up to 1.12 and opaque, then settling to 1. */
    private fun pop(p: Float, from: Float, peak: Float, settled: Float, startScale: Float): PartState {
        val pct = p * 100f
        return when {
            pct < from -> PartState(0f, startScale)
            pct < peak -> span(p, from, peak, EaseOut).let { PartState(it, lerp(startScale, 1.12f, it)) }
            else -> PartState(1f, lerp(1.12f, 1f, span(p, peak, settled, EaseOut)))
        }
    }

    fun ours(p: Float) = pop(p, 21.43f, 25.71f, 30f, 0.4f)

    fun person(p: Float) = pop(p, 69.29f, 73.57f, 77.14f, 0.6f)

    fun word(p: Float): Float = span(p, 67.14f, 78.57f, EaseOut)
}
