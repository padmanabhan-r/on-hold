// Draws a MapScene on a Compose canvas: the lit paper cards of the path, the
// dark options not taken, the wire between them and the signal it carries.
// The motion grammar is DESIGN.md's: a node lights once, its options fan in
// one after another, a line draws itself once with its key badge flashing and
// rippling, arrows stream along the wire (64 dp/s after a key press, 34 dp/s
// on hold, green 120 dp/s when a person answers), the pager ring chases on
// hold and flashes green, and dialling pulses two rings from the start. When
// the scene is still, each of these is its designed still frame.
//
// Everything is drawn from the scene and a clock, with no state of its own, so
// a frozen clock gives a frozen frame. The start screen's preview draws with
// this; the live call's map canvas will too.
package site.hammerlimbo.onhold.ui.map

import android.graphics.BlurMaskFilter
import android.os.Build
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.sp
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.core.NodeKind
import site.hammerlimbo.onhold.map.Current
import site.hammerlimbo.onhold.map.MapRect
import site.hammerlimbo.onhold.map.MapScene
import site.hammerlimbo.onhold.map.MapSignal
import site.hammerlimbo.onhold.map.MapSignals
import site.hammerlimbo.onhold.map.PagerRing
import site.hammerlimbo.onhold.map.PlacedEdge
import site.hammerlimbo.onhold.map.PlacedNode
import site.hammerlimbo.onhold.map.PlacedStub
import site.hammerlimbo.onhold.map.RingMode
import site.hammerlimbo.onhold.map.SignalTone
import site.hammerlimbo.onhold.map.StepLine
import site.hammerlimbo.onhold.ui.motion.HouseEasing
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldSignals
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme
import site.hammerlimbo.onhold.ui.theme.OnHoldType
import kotlin.math.atan2
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** How long each one-shot runs, in ms (the web's timings). */
private object Timing {
    const val NODE_LIGHT = 760L
    const val EDGE_DRAW = 640L
    const val KEY_FLASH = 900L
    const val KEY_RIPPLE = 1_100L
    const val FAN = 560L
    const val FAN_STEP = 120L
    const val FAN_DELAY = 180L
    const val DIAL_PERIOD = 2_400L
    const val CHASE_PERIOD = 3_200L
    const val FLASH_HALF = 420L
    const val FLASH_HALVES = 6
}

/** Spacing between the arrows on the wire, in dp. */
private const val ARROW_SPACING = 30f

/** Map labels follow the system font size up to this many times their size (see `measure`). */
private const val MAP_FONT_SCALE_MAX = 1.3f

/** The text measurer, type roles and signal colours the map is drawn with. */
@Stable
class MapPaint internal constructor(
    internal val measurer: TextMeasurer,
    internal val type: OnHoldType,
    internal val signals: OnHoldSignals,
) {
    // One native paint for the soft shadows, reused every frame.
    internal val shadowPaint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    internal val blurs = HashMap<Float, BlurMaskFilter>()

    // Each label's fitted layout, found once: a frame measures nothing new.
    internal val fitted = HashMap<FitKey, TextLayoutResult>()
}

/** How far a one-line map name may shrink before it is cut with an ellipsis. */
private const val ONE_LINE_FLOOR = 0.72f

internal data class FitKey(val text: String, val style: TextStyle, val width: Int, val height: Int, val maxLines: Int)

/** True when a line of this layout starts inside a word ("PER" / "SON"). */
internal fun TextLayoutResult.breaksWord(): Boolean {
    val text = layoutInput.text.text
    for (line in 1 until lineCount) {
        val start = getLineStart(line)
        if (start in 1 until text.length && !text[start - 1].isWhitespace() && text[start - 1] != '-') return true
    }
    return false
}

@Composable
fun rememberMapPaint(): MapPaint {
    // Every label on a map fits in this cache, so a frame measures nothing new.
    val measurer = rememberTextMeasurer(cacheSize = 64)
    val type = OnHoldTheme.type
    val signals = OnHoldTheme.signals
    return remember(measurer, type, signals) { MapPaint(measurer, type, signals) }
}

/** How the map's dp grid maps onto the canvas: a scale and an offset in px. */
@Immutable
data class MapFit(val scale: Float, val offset: Offset)

/**
 * Fits [bounds] (dp) into [size] (px), centred, never zoomed in past
 * [maxZoom], as the web's fit (FIT_MAX_ZOOM 1.35).
 */
fun fitMap(bounds: MapRect, size: Size, density: Float, maxZoom: Float = 1.35f): MapFit {
    val width = bounds.width * density
    val height = bounds.height * density
    if (width <= 0f || height <= 0f || size.width <= 0f || size.height <= 0f) return MapFit(1f, Offset.Zero)
    val scale = min(maxZoom, min(size.width / width, size.height / height))
    return MapFit(
        scale = scale,
        offset = Offset(
            (size.width - width * scale) / 2 - bounds.left * density * scale,
            (size.height - height * scale) / 2 - bounds.top * density * scale,
        ),
    )
}

/** Draws [scene] as it stands at [nowMs] on the scene's clock, placed by [fit]. */
fun DrawScope.drawMap(scene: MapScene, nowMs: Long, fit: MapFit, paint: MapPaint) {
    withTransform({
        translate(fit.offset.x, fit.offset.y)
        scale(fit.scale, fit.scale, Offset.Zero)
    }) {
        MapPainter(this, scene, nowMs, paint).draw()
    }
}

private enum class Tone { Amber, Green, None }

private class MapPainter(
    private val scope: DrawScope,
    private val scene: MapScene,
    private val now: Long,
    private val paint: MapPaint,
) {
    private val density = scope.density
    private val signals = paint.signals
    private val tone = when (scene.signal) {
        MapSignal.Answered, MapSignal.Joined -> Tone.Green
        MapSignal.Dialling, MapSignal.Menu, MapSignal.Hold -> Tone.Amber
        MapSignal.Still -> Tone.None
    }

    // The resting preview shows the answered call settled: still, but green.
    private val wireTone = if (tone == Tone.None && scene.ring == RingMode.Lit) Tone.Green else tone

    fun draw() {
        val geometry = scene.geometry
        for (stub in geometry.stubs) stubLine(stub)
        for (edge in geometry.edges) edgeLine(edge)
        for (stub in geometry.stubs) stubCard(stub)
        for (node in geometry.nodes) node(node)
        for (edge in geometry.edges) edgeBadge(edge)
        for (stub in geometry.stubs) stubBadge(stub)
        // Once the call is over the path settles into a solid lit line, with no ring left at its end.
        if (scene.ring != RingMode.Off) scene.here?.let { pagerRing(it) }
        if (scene.signal == MapSignal.Dialling) {
            geometry.nodes.firstOrNull { it.node.kind == NodeKind.Start }?.let { dial(it) }
        }
    }

    // ---- time ----

    /** ms since [key] first appeared, or null when it is settled (or the scene is still). */
    private fun age(key: String): Long? {
        if (scene.still) return null
        val at = scene.appearedAt[key] ?: return null
        return now - at
    }

    /** Eased progress of a one-shot [duration] long, starting [delay] after [age]; 1 when settled. */
    private fun progress(age: Long?, duration: Long, delay: Long = 0): Float {
        if (age == null) return 1f
        val t = ((age - delay).toFloat() / duration).coerceIn(0f, 1f)
        return HouseEasing.transform(t)
    }

    private fun px(dp: Float) = dp * density
    private fun rect(r: MapRect) = Rect(px(r.left), px(r.top), px(r.right), px(r.bottom))

    // ---- lines ----

    private fun stepPath(line: StepLine): Path {
        val points = line.points.map { Offset(px(it.x), px(it.y)) }
        val path = Path()
        path.moveTo(points.first().x, points.first().y)
        for (i in 1 until points.size - 1) {
            val prev = points[i - 1]
            val corner = points[i]
            val next = points[i + 1]
            val r = min(px(10f), min(distance(prev, corner), distance(corner, next)) / 2)
            val a = corner - direction(prev, corner) * r
            val b = corner + direction(corner, next) * r
            path.lineTo(a.x, a.y)
            path.quadraticTo(corner.x, corner.y, b.x, b.y)
        }
        path.lineTo(points.last().x, points.last().y)
        return path
    }

    private fun distance(a: Offset, b: Offset) = hypot(b.x - a.x, b.y - a.y)
    private fun direction(a: Offset, b: Offset): Offset {
        val d = distance(a, b)
        return if (d == 0f) Offset.Zero else Offset((b.x - a.x) / d, (b.y - a.y) / d)
    }

    /** The part of [path] drawn so far, [fraction] of its length. */
    private fun partial(path: Path, fraction: Float): Path {
        if (fraction >= 1f) return path
        val measure = PathMeasure()
        measure.setPath(path, false)
        val out = Path()
        measure.getSegment(0f, measure.length * fraction, out, true)
        return out
    }

    private fun toneColor(t: Tone) = if (t == Tone.Green) signals.green else signals.amber

    private fun edgeLine(edge: PlacedEdge) {
        val drawn = if (edge.superseded) 1f else progress(age(MapScene.edgeKey(edge.childId)), Timing.EDGE_DRAW)
        val path = stepPath(edge.line)
        val color = when {
            !edge.active -> OnHoldColors.Line3
            wireTone == Tone.Green -> signals.green
            else -> OnHoldColors.Text
        }
        val width = px(if (edge.active) 2.25f else 1.5f)
        val dash = if (edge.superseded) PathEffect.dashPathEffect(floatArrayOf(px(4f), px(4f))) else null
        scope.drawPath(partial(path, drawn), color, style = Stroke(width, cap = StrokeCap.Butt, pathEffect = dash))
        if (edge.active) {
            // The arrowhead into the next node lands as the line arrives.
            val alpha = ((drawn - 0.8f) / 0.2f).coerceIn(0f, 1f)
            val to = edge.line.to
            val head = Path().apply {
                moveTo(px(to.x - 4.5f), px(to.y - 10f))
                lineTo(px(to.x), px(to.y - 4f))
                lineTo(px(to.x + 4.5f), px(to.y - 10f))
            }
            scope.drawPath(head, color, alpha = alpha, style = Stroke(width, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        if (scene.still || drawn < 1f) return
        val current = MapSignals.currentFor(scene.signal, edge.active, scene.isLatest(edge)) ?: return
        arrows(path, current)
    }

    private fun stubFan(stub: PlacedStub): Float =
        progress(age(stub.id), Timing.FAN, Timing.FAN_DELAY + stub.index * Timing.FAN_STEP)

    private fun stubLine(stub: PlacedStub) {
        val fan = stubFan(stub)
        if (fan <= 0f) return
        val chosen = scene.isChosen(stub)
        val path = stepPath(stub.line)
        val style = if (chosen) {
            Stroke(px(2f))
        } else {
            Stroke(px(1.25f), pathEffect = PathEffect.dashPathEffect(floatArrayOf(px(3f), px(4f))))
        }
        scope.drawPath(path, if (chosen) signals.amber else OnHoldColors.Line3, alpha = fan, style = style)
        if (chosen && !scene.still) arrows(path, Current(SignalTone.Amber, 64f))
    }

    /** The signal on the wire: chevrons 30 dp apart, faded in and out at the line's ends. */
    private fun arrows(path: Path, current: Current) {
        val measure = PathMeasure()
        measure.setPath(path, false)
        val length = measure.length
        if (length <= 0f) return
        val lengthDp = length / density
        val count = max(1, (lengthDp / ARROW_SPACING).roundToInt())
        val seconds = max(0.6f, lengthDp / current.speed)
        val color = if (current.tone == SignalTone.Green) signals.green else signals.amber
        val chevron = Path().apply {
            moveTo(px(-3.5f), px(-3.4f))
            lineTo(px(1.8f), 0f)
            lineTo(px(-3.5f), px(3.4f))
        }
        val stroke = Stroke(px(2.4f), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val cycle = (now / 1000f) / seconds
        for (i in 0 until count) {
            val phase = (cycle + i.toFloat() / count).let { it - floor(it) }
            val alpha = when {
                phase < 0.12f -> phase / 0.12f
                phase < 0.85f -> 1f
                else -> (1f - phase) / 0.15f
            }
            val at = measure.getPosition(phase * length)
            val tangent = measure.getTangent(phase * length)
            val degrees = Math.toDegrees(atan2(tangent.y, tangent.x).toDouble()).toFloat()
            scope.withTransform({
                translate(at.x, at.y)
                rotate(degrees, Offset.Zero)
            }) {
                drawPath(chevron, color, alpha = alpha, style = stroke)
            }
        }
    }

    // ---- nodes ----

    private fun cornerRadius(kind: NodeKind, box: MapRect) = when (kind) {
        NodeKind.Start -> 16f
        NodeKind.Prompt -> 10f
        NodeKind.Outcome -> box.height / 2
    }

    private fun node(placed: PlacedNode) {
        val node = placed.node
        val box = rect(placed.box)
        val radius = px(cornerRadius(node.kind, placed.box))
        val age = age(MapScene.nodeKey(node.id))
        // The web's node-light: in by 40% of 760 ms, from 1.7x brightness.
        val shown = if (age == null) 1f else HouseEasing.transform((age / (0.4f * Timing.NODE_LIGHT)).coerceIn(0f, 1f))
        val settle = progress(age, Timing.NODE_LIGHT)
        if (shown <= 0f) return
        val lit = node.active || node.here
        val start = node.kind == NodeKind.Start
        val fill = when {
            start -> OnHoldColors.Panel3
            lit -> OnHoldColors.Paper
            else -> OnHoldColors.Panel2
        }
        val textColor = when {
            start -> OnHoldColors.Text
            lit -> OnHoldColors.Ink
            else -> OnHoldColors.Text2
        }
        val hereTone = if (node.here) wireTone else Tone.None
        val border = when {
            hereTone != Tone.None -> toneColor(hereTone)
            start && lit -> OnHoldColors.Text
            lit -> OnHoldColors.Paper
            else -> OnHoldColors.Line2
        }
        // Depth and glow: lit paper casts a shadow; the current node glows in its signal colour.
        if (hereTone != Tone.None && scene.glow) {
            if (hereTone == Tone.Green) {
                softShadow(box, radius, dy = 12f, blur = 28f, spread = -8f, color = signals.greenGlow, alpha = shown)
            } else {
                softShadow(box, radius, dy = 10f, blur = 24f, spread = -10f, color = signals.amberGlow, alpha = shown)
            }
        }
        if (lit && !start) softShadow(box, radius, dy = 8f, blur = 18f, spread = -8f, color = Color.Black.copy(alpha = 0.7f), alpha = shown)
        if (hereTone != Tone.None && scene.glow) {
            val spread = px(if (hereTone == Tone.Green) 5f else 4f)
            val halo = if (hereTone == Tone.Green) signals.greenSoft else signals.amberSoft
            scope.drawRoundRect(
                halo,
                topLeft = Offset(box.left - spread, box.top - spread),
                size = Size(box.width + 2 * spread, box.height + 2 * spread),
                cornerRadius = CornerRadius(radius + spread),
                alpha = shown,
            )
        }
        scope.drawRoundRect(fill, box.topLeft, box.size, CornerRadius(radius), alpha = shown)
        val stroke = px(1.5f)
        scope.drawRoundRect(
            border,
            topLeft = Offset(box.left + stroke / 2, box.top + stroke / 2),
            size = Size(box.width - stroke, box.height - stroke),
            cornerRadius = CornerRadius(radius - stroke / 2),
            alpha = shown,
            style = Stroke(stroke),
        )
        nodeText(placed, box, textColor, shown)
        if (settle < 1f) {
            // The flash of light as a node is first heard, fading as it settles.
            val glow = Path().apply { addRoundRect(androidx.compose.ui.geometry.RoundRect(box, CornerRadius(radius))) }
            scope.clipPath(glow) { drawRect(Color.White, box.topLeft, box.size, alpha = 0.55f * (1f - settle) * shown) }
        }
    }

    private fun nodeText(placed: PlacedNode, box: Rect, color: Color, alpha: Float) {
        val type = paint.type
        when (placed.node.kind) {
            NodeKind.Prompt -> {
                val padX = px(9f)
                val layout = measure(placed.name, type.mapNode, box.width - 2 * padX, box.height - px(6f), maxLines = 1, TextAlign.Center)
                drawTextAt(layout, Offset(box.left + padX, box.top + (box.height - layout.size.height) / 2), color, alpha)
            }
            NodeKind.Outcome -> {
                val padX = px(7f)
                val layout = measure(placed.name.uppercase(), type.mapOutcome, box.width - 2 * padX, box.height - px(12f), maxLines = 2, TextAlign.Center)
                drawTextAt(layout, Offset(box.left + padX, box.top + (box.height - layout.size.height) / 2), color, alpha)
            }
            NodeKind.Start -> {
                val layout = measure(placed.name, type.mapStart, box.width - px(8f), box.height, maxLines = 1, TextAlign.Center)
                drawTextAt(layout, Offset(box.left + px(4f), box.top + (box.height - layout.size.height) / 2), color, alpha)
            }
        }
    }

    /**
     * [text] laid out in a [maxWidth] × [maxHeight] px box. The map's boxes
     * are a fixed grid, so a large system font can't make them bigger: the
     * text keeps the user's size where it fits, up to [MAP_FONT_SCALE_MAX]
     * times its size, and steps down until it fits whole, with no word
     * broken, never below its size at font scale 1. Only a label that
     * doesn't fit even then is cut with an ellipsis. The cap keeps short
     * labels (options not taken) from growing past the longer ones on the
     * path, which must step down to fit; the map is also listed in words
     * under "The path so far", at the full font size.
     */
    private fun measure(text: String, style: TextStyle, maxWidth: Float, maxHeight: Float, maxLines: Int, align: TextAlign): TextLayoutResult {
        val width = max(1, maxWidth.toInt())
        val height = max(1, maxHeight.toInt())
        val aligned = style.copy(textAlign = align)
        return paint.fitted.getOrPut(FitKey(text, aligned, width, height, maxLines)) {
            // A one-line name may step down further before it is cut, so a short menu name reads whole (the web's map).
            val floor = aligned.fontSize.value / max(1f, scope.fontScale) * if (maxLines == 1) ONE_LINE_FLOOR else 1f
            fun at(size: Float) = paint.measurer.measure(
                text = text,
                style = aligned.copy(fontSize = size.sp),
                overflow = TextOverflow.Ellipsis,
                maxLines = maxLines,
                constraints = Constraints.fixedWidth(width),
            )
            fun TextLayoutResult.fits() = !hasVisualOverflow && size.height <= height && !breaksWord()
            var size = min(aligned.fontSize.value, floor * MAP_FONT_SCALE_MAX)
            var layout = at(size)
            while (!layout.fits() && size > floor) {
                size = max(floor, size * 0.92f)
                layout = at(size)
            }
            layout
        }
    }

    private fun drawTextAt(layout: TextLayoutResult, topLeft: Offset, color: Color, alpha: Float) {
        scope.drawText(layout, color = color, topLeft = topLeft, alpha = alpha)
    }

    // ---- options not taken ----

    private fun stubCard(stub: PlacedStub) {
        val fan = stubFan(stub)
        if (fan <= 0f) return
        val chosen = scene.isChosen(stub)
        val box = rect(stub.box)
        val radius = CornerRadius(px(10f))
        // The fan-in reveals each option from its top edge down.
        scope.clipRect(box.left - px(2f), box.top - px(2f), box.right + px(2f), box.top + box.height * fan + px(2f)) {
            drawRoundRect(
                if (chosen) signals.amberSoft else OnHoldColors.Canvas.copy(alpha = 0.7f),
                box.topLeft,
                box.size,
                radius,
                alpha = fan,
            )
            val stroke = px(1.5f)
            drawRoundRect(
                if (chosen) signals.amber else OnHoldColors.Line2,
                topLeft = Offset(box.left + stroke / 2, box.top + stroke / 2),
                size = Size(box.width - stroke, box.height - stroke),
                cornerRadius = CornerRadius(radius.x - stroke / 2),
                alpha = fan,
                style = if (chosen) {
                    Stroke(stroke)
                } else {
                    Stroke(stroke, pathEffect = PathEffect.dashPathEffect(floatArrayOf(px(4.5f), px(3f))))
                },
            )
            val padX = px(6f)
            val layout = measure(stub.label, paint.type.mapOption, box.width - 2 * padX, box.height - px(4f), maxLines = 1, TextAlign.Center)
            drawTextAt(
                layout,
                Offset(box.left + padX, box.top + (box.height - layout.size.height) / 2),
                if (chosen) OnHoldColors.Text else OnHoldColors.Text3,
                fan,
            )
        }
    }

    // ---- key badges ----

    private class BadgeLook(val fill: Color, val border: Color, val text: Color, val dashed: Boolean)

    private fun edgeBadge(edge: PlacedEdge) {
        val text = when (val action = edge.action) {
            is MapViewAction.Key -> action.keys
            is MapViewAction.Speech -> "\u201C${action.phrase}\u201D"
            MapViewAction.Connect, MapViewAction.Wait -> return
        }
        val look = when {
            !edge.active -> BadgeLook(OnHoldColors.Panel2, OnHoldColors.Line2, OnHoldColors.Text2, dashed = false)
            wireTone == Tone.Green -> BadgeLook(OnHoldColors.Canvas, signals.green, OnHoldColors.Text, dashed = false)
            else -> BadgeLook(OnHoldColors.Canvas, OnHoldColors.Text, OnHoldColors.Text, dashed = false)
        }
        // A badge flashes once, as its line first draws.
        val fresh = if (edge.superseded) null else age(MapScene.edgeKey(edge.childId))
        badge(edge.line.label.x, edge.line.label.y, text, paint.type.keyBadge, 24f, look, fresh, alpha = 1f)
    }

    private fun stubBadge(stub: PlacedStub) {
        val fan = stubFan(stub)
        if (fan <= 0f) return
        val chosen = scene.isChosen(stub)
        val look = if (chosen) {
            BadgeLook(signals.amber, signals.amber, OnHoldColors.Ink, dashed = false)
        } else {
            BadgeLook(OnHoldColors.Canvas, OnHoldColors.Line2, OnHoldColors.Text3, dashed = true)
        }
        val pressed = if (chosen && !scene.still) scene.keySince?.let { now - it } else null
        badge(stub.line.label.x, stub.line.label.y, stub.key, paint.type.optionKeyBadge, 22f, look, pressed, alpha = fan)
    }

    /**
     * A key badge centred on ([x], [y]) dp. [flashAge] is ms since its key
     * was pressed: it starts amber at 1.3x and settles, and one amber ripple
     * spreads from it. Null draws it settled.
     */
    private fun badge(x: Float, y: Float, text: String, style: TextStyle, height: Float, look: BadgeLook, flashAge: Long?, alpha: Float) {
        val layout = paint.measurer.measure(text = text, style = style, maxLines = 1)
        // A large system font makes the digit taller; the badge grows with it.
        val h = max(px(height), layout.size.height + px(6f))
        val w = max(h, layout.size.width + px(14f))
        val center = Offset(px(x), px(y))
        val box = Rect(center.x - w / 2, center.y - h / 2, center.x + w / 2, center.y + h / 2)
        val radius = CornerRadius(h / 2)
        val flash = if (flashAge == null) 1f else HouseEasing.transform((flashAge.toFloat() / Timing.KEY_FLASH).coerceIn(0f, 1f))
        val scale = 1.3f + (1f - 1.3f) * flash
        val amber = signals.amber
        scope.withTransform({ scale(scale, scale, center) }) {
            drawRoundRect(lerp(amber, look.fill, flash), box.topLeft, box.size, radius, alpha = alpha)
            val stroke = px(1.5f)
            drawRoundRect(
                lerp(amber, look.border, flash),
                topLeft = Offset(box.left + stroke / 2, box.top + stroke / 2),
                size = Size(box.width - stroke, box.height - stroke),
                cornerRadius = CornerRadius(radius.x - stroke / 2),
                alpha = alpha,
                style = if (look.dashed && flash >= 1f) {
                    Stroke(stroke, pathEffect = PathEffect.dashPathEffect(floatArrayOf(px(3.5f), px(2.5f))))
                } else {
                    Stroke(stroke)
                },
            )
            drawText(
                layout,
                color = lerp(OnHoldColors.Ink, look.text, flash),
                topLeft = Offset(center.x - layout.size.width / 2f, center.y - layout.size.height / 2f),
                alpha = alpha,
            )
        }
        if (flashAge != null && flashAge in 0 until Timing.KEY_RIPPLE) {
            val t = HouseEasing.transform(flashAge.toFloat() / Timing.KEY_RIPPLE)
            val ripple = 1f + 1.8f * t
            val inset = px(2f)
            scope.withTransform({ scale(ripple, ripple, center) }) {
                drawRoundRect(
                    amber,
                    topLeft = Offset(box.left - inset, box.top - inset),
                    size = Size(box.width + 2 * inset, box.height + 2 * inset),
                    cornerRadius = CornerRadius(radius.x + inset),
                    alpha = 0.95f * (1f - t) * alpha,
                    style = Stroke(px(2f)),
                )
            }
        }
    }

    // ---- the pager ring and dialling ----

    private fun pagerRing(placed: PlacedNode) {
        val gap = PagerRing.GAP
        val box = placed.box
        val radius = cornerRadius(placed.node.kind, box)
        val points = PagerRing.perimeterPoints(box.width + 2 * gap, box.height + 2 * gap, radius + gap, PagerRing.DOTS)
        val fill = when (scene.ring) {
            RingMode.Lit -> signals.green
            RingMode.Off -> OnHoldColors.Panel3
            RingMode.Steady, RingMode.Chase -> signals.amber
        }
        val edge = if (scene.ring == RingMode.Off) OnHoldColors.Line2 else OnHoldColors.Canvas
        val sinceStatus = now - scene.statusSince
        for ((i, point) in points.withIndex()) {
            val opacity = when (scene.ring) {
                RingMode.Chase -> if (scene.still) {
                    PagerRing.STILL_CHASE[i]
                } else {
                    // Each light peaks in turn, clockwise, once every 3.2 s, then dims to 22%.
                    val period = Timing.CHASE_PERIOD.toFloat()
                    val local = ((sinceStatus + period - i * period / PagerRing.DOTS) % period + period) % period / period
                    if (local < 0.38f) 1f + (0.22f - 1f) * (local / 0.38f) else 0.22f
                }
                RingMode.Lit -> if (scene.still || sinceStatus >= Timing.FLASH_HALF * Timing.FLASH_HALVES) {
                    1f
                } else {
                    // Every light flashes three times as a person answers.
                    val half = (sinceStatus / Timing.FLASH_HALF).toInt()
                    var f = (sinceStatus % Timing.FLASH_HALF).toFloat() / Timing.FLASH_HALF
                    if (half % 2 == 1) f = 1f - f
                    1f + (0.25f - 1f) * FastOutSlowInEasing.transform(f)
                }
                RingMode.Steady, RingMode.Off -> 1f
            }
            val center = Offset(px(box.left - gap + point.x), px(box.top - gap + point.y))
            scope.drawCircle(fill, px(PagerRing.DOT_RADIUS), center, alpha = opacity)
            scope.drawCircle(edge, px(PagerRing.DOT_RADIUS), center, alpha = opacity, style = Stroke(px(1.5f)))
        }
    }

    /** Two amber rings pulse out from Call start, and a dotted line reaches toward the first menu. */
    private fun dial(start: PlacedNode) {
        val box = rect(start.box)
        val ring = Rect(box.left - px(2f), box.top - px(2f), box.right + px(2f), box.bottom + px(2f))
        val since = now - scene.statusSince
        val amber = signals.amber
        val reachTop = box.bottom + px(4f)
        val reachLength = px(52f)
        val dots = Stroke(px(3f), cap = StrokeCap.Round, pathEffect = PathEffect.dashPathEffect(floatArrayOf(0.01f, px(6f))))
        if (scene.still) {
            scope.drawRoundRect(amber, ring.topLeft, ring.size, CornerRadius(px(18f)), alpha = 0.6f, style = Stroke(px(2f)))
            scope.drawLine(amber, Offset(box.center.x, reachTop), Offset(box.center.x, reachTop + reachLength), dots.width, StrokeCap.Round, dots.pathEffect)
            return
        }
        for (k in 0..1) {
            val local = since - k * (Timing.DIAL_PERIOD / 2)
            if (local < 0) continue
            val t = HouseEasing.transform((local % Timing.DIAL_PERIOD).toFloat() / Timing.DIAL_PERIOD)
            scope.withTransform({ scale(1f + 0.55f * t, 1f + 1.1f * t, ring.center) }) {
                drawRoundRect(amber, ring.topLeft, ring.size, CornerRadius(px(18f)), alpha = 0.85f * (1f - t), style = Stroke(px(2f)))
            }
        }
        val phase = (since % Timing.DIAL_PERIOD).toFloat() / Timing.DIAL_PERIOD
        val reach = if (phase < 0.6f) FastOutSlowInEasing.transform(phase / 0.6f) else 1f
        val alpha = if (phase < 0.6f) 1f else 1f - (phase - 0.6f) / 0.4f
        if (reach > 0f) {
            scope.drawLine(
                amber,
                Offset(box.center.x, reachTop),
                Offset(box.center.x, reachTop + reachLength * reach),
                dots.width,
                StrokeCap.Round,
                dots.pathEffect,
                alpha = alpha,
            )
        }
    }

    // ---- soft shadows ----

    /**
     * A CSS-style box shadow: [dy], [blur] and [spread] in dp. Drawn with a
     * native blur, which hardware rendering supports from API 28; below that
     * the shadow is left out rather than drawn hard.
     */
    private fun softShadow(box: Rect, radius: Float, dy: Float, blur: Float, spread: Float, color: Color, alpha: Float) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return
        // CSS blur is twice the Gaussian sigma; BlurMaskFilter's radius is about sigma / 0.577.
        val blurRadius = max(0.5f, (px(blur) / 2f - 0.5f) / 0.57735f)
        val nativePaint = paint.shadowPaint
        nativePaint.color = color.copy(alpha = color.alpha * alpha).toArgb()
        nativePaint.maskFilter = paint.blurs.getOrPut(blurRadius) { BlurMaskFilter(blurRadius, BlurMaskFilter.Blur.NORMAL) }
        val s = px(spread)
        val r = max(0f, radius + s)
        scope.drawIntoCanvas { canvas ->
            canvas.nativeCanvas.drawRoundRect(
                box.left - s,
                box.top - s + px(dy),
                box.right + s,
                box.bottom + s + px(dy),
                r,
                r,
                nativePaint,
            )
        }
    }
}
