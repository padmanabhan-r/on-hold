// The live call's menu map: the shared map drawing (MapDrawing.kt) driven by
// the replay's delivered events instead of the preview's script. Each motion
// starts when its event arrives, timed on the session's own clock, so
// leaving and coming back, rotating or refitting never replays one. The map
// is fitted whole and refits, over 400 ms, as it grows; a map too big to read
// whole pans to keep the current node in view (LiveFit). Under Reduced_Motion
// every motion is its still frame and the refit is a cut. Over the canvas, an
// invisible node per map part gives TalkBack a label for each, in tree order.
package site.hammerlimbo.onhold.ui.map

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntSize
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.currentStateAsState
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.map.LiveFit
import site.hammerlimbo.onhold.map.LiveMapFrame
import site.hammerlimbo.onhold.map.LiveMapTracker
import site.hammerlimbo.onhold.map.MapRect
import site.hammerlimbo.onhold.ui.motion.HouseEasing
import site.hammerlimbo.onhold.ui.motion.MAP_FRAME_MS
import site.hammerlimbo.onhold.ui.motion.rememberReducedMotion
import kotlin.math.roundToInt

/** What the map is fitted to. */
enum class MapFocus {
    /** The whole map. */
    All,

    /** The node the call is at and the row above it: the phone's person-answered moment. */
    Here,
}

/** After the call ends, the frame loop runs this long more, so the last one-shots finish. */
private const val SETTLE_MS = 2_000L

/**
 * The live map for [viewModel]'s call: folds its delivered events each time
 * its state changes. A tick that delivers nothing returns the same frame.
 */
@Composable
fun rememberLiveMapFrame(viewModel: CallViewModel): LiveMapFrame {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val tracker = remember(viewModel) { LiveMapTracker.of(viewModel.assets) }
    // The state is the key, so each delivery folds in; the list itself holds
    // every event, so a conflated state never drops one.
    return remember(tracker, state) { tracker.update(viewModel.delivered) }
}

/** The fit, animated between refits. Read in the draw and layout phases only. */
@Stable
private class FitMotion {
    val scale = Animatable(1f)
    val x = Animatable(0f)
    val y = Animatable(0f)
    var placed by mutableStateOf(false)

    fun fit() = MapFit(scale.value, Offset(x.value, y.value))

    suspend fun go(target: MapFit, animate: Boolean) {
        if (!animate || !placed) {
            scale.snapTo(target.scale)
            x.snapTo(target.offset.x)
            y.snapTo(target.offset.y)
            placed = true
            return
        }
        coroutineScope {
            val spec = tween<Float>(MAP_FRAME_MS, easing = HouseEasing)
            launch { scale.animateTo(target.scale, spec) }
            launch { x.animateTo(target.offset.x, spec) }
            launch { y.animateTo(target.offset.y, spec) }
        }
    }
}

/**
 * Draws [frame], the live map, filling the space given. [clock] is the clock
 * the frame's event times are on (CallViewModel.now); [label] names the map
 * for TalkBack and is read before its parts.
 */
@Composable
fun MapCanvas(
    frame: LiveMapFrame,
    clock: () -> Long,
    label: String,
    modifier: Modifier = Modifier,
    focus: MapFocus = MapFocus.All,
    reducedMotion: Boolean = rememberReducedMotion(),
) {
    val paint = rememberMapPaint()
    val density = LocalDensity.current.density
    val scene = if (reducedMotion) frame.scene.copy(still = true) else frame.scene

    // Only the canvas reads the time, so a running map redraws without recomposing.
    val now = remember { mutableLongStateOf(clock()) }
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val visible = lifecycle.isAtLeast(Lifecycle.State.STARTED)
    LaunchedEffect(frame, reducedMotion, visible) {
        now.longValue = clock()
        if (reducedMotion || !visible) return@LaunchedEffect
        while (isActive) {
            withFrameMillis { now.longValue = clock() }
            val endedAt = frame.lastEventAt
            if (frame.ended && endedAt != null && now.longValue - endedAt > SETTLE_MS) break
        }
    }

    var size by remember { mutableStateOf(IntSize.Zero) }
    val geometry = frame.scene.geometry
    val bounds = if (focus == MapFocus.Here) LiveFit.focusBounds(geometry) else geometry.bounds
    val hereBox = geometry.nodes.firstOrNull { it.node.here }?.box ?: geometry.nodes.lastOrNull()?.box
    val target = remember(bounds, hereBox, size, density) {
        val fit = LiveFit.fit(bounds, hereBox, size.width.toFloat(), size.height.toFloat(), density)
        MapFit(fit.scale, Offset(fit.x, fit.y))
    }
    val motion = remember { FitMotion() }
    LaunchedEffect(target) {
        if (size != IntSize.Zero) motion.go(target, animate = !reducedMotion)
    }

    Box(
        modifier
            .onSizeChanged { size = it }
            .semantics { isTraversalGroup = true },
    ) {
        Canvas(
            Modifier
                .fillMaxSize()
                .semantics {
                    contentDescription = label
                    traversalIndex = -1f
                },
        ) {
            if (!motion.placed) return@Canvas
            drawMap(scene, if (scene.still) 0L else now.longValue, motion.fit(), paint)
        }
        if (motion.placed) {
            for ((index, part) in frame.labels.withIndex()) {
                Box(
                    Modifier
                        .placeOver(part.box, motion, density)
                        .semantics {
                            contentDescription = part.text
                            traversalIndex = index.toFloat()
                        },
                )
            }
        }
    }
}

/** Sizes and places an empty box over [box] (dp, the map's origin) as the map is drawn now. */
private fun Modifier.placeOver(box: MapRect, motion: FitMotion, density: Float): Modifier = layout { measurable, _ ->
    val fit = motion.fit()
    val unit = density * fit.scale
    val width = (box.width * unit).roundToInt().coerceAtLeast(1)
    val height = (box.height * unit).roundToInt().coerceAtLeast(1)
    val placeable = measurable.measure(Constraints.fixed(width, height))
    layout(width, height) {
        placeable.place((box.left * unit + fit.offset.x).roundToInt(), (box.top * unit + fit.offset.y).roundToInt())
    }
}
