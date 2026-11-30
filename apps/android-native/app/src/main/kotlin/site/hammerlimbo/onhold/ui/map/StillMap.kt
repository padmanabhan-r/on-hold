// A saved map, drawn with the live map's own painter as a still, settled map
// on the bench grid: a saved menu's miniature and a past call's map. The
// path the call took is lit paper, the options it heard but didn't take are
// dashed, and nothing moves. Decorative to TalkBack: the screens list the
// same branches in words beside it (MapMiniature.tsx is aria-hidden).
package site.hammerlimbo.onhold.ui.map

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.MapView
import site.hammerlimbo.onhold.map.MapLayout
import site.hammerlimbo.onhold.map.MapScene
import site.hammerlimbo.onhold.map.MapSignals
import site.hammerlimbo.onhold.ui.theme.benchGrid

private val StillMapShape = RoundedCornerShape(10.dp)

/** [view] fitted whole into the space given, on a [grid] dp grid. */
@Composable
fun StillMap(view: MapView, modifier: Modifier = Modifier, grid: Dp = 20.dp, maxZoom: Float = 1.35f) {
    val paint = rememberMapPaint()
    val density = LocalDensity.current.density
    val scene = remember(view) {
        MapScene(
            geometry = MapLayout.layout(view),
            signal = MapSignals.signalFor(CallStatus.Ended),
            ring = MapSignals.ringFor(CallStatus.Ended),
            pendingKey = null,
            statusSince = 0,
            keySince = null,
            appearedAt = emptyMap(),
            still = true,
            glow = false,
        )
    }
    Box(
        modifier
            .clip(StillMapShape)
            .benchGrid(cell = grid)
            .padding(8.dp)
            .clearAndSetSemantics { },
    ) {
        Canvas(Modifier.matchParentSize()) {
            drawMap(scene, 0L, fitMap(scene.geometry.bounds, size, density, maxZoom), paint)
        }
    }
}
