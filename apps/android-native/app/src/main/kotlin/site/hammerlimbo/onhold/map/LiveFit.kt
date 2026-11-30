// Where the live map sits in its box. It is fitted whole and centred, never
// zoomed in past 1.35x (the web's FIT_MAX_ZOOM). The live map is the hero, so
// it is never shrunk below a readable zoom either: a map too big for its box
// at that zoom is panned to keep the node the call is at in view, clamped so
// no empty space opens at an edge. Pure Kotlin, in px.
package site.hammerlimbo.onhold.map

import kotlin.math.max
import kotlin.math.min

/** A scale and an offset in px: a map point p (dp) draws at p × density × scale + offset. */
data class ViewFit(val scale: Float, val x: Float, val y: Float)

object LiveFit {
    const val MAX_ZOOM = 1.35f

    /** The smallest zoom the live map is drawn at; below it, the map pans instead. */
    const val MIN_ZOOM = 0.75f

    /** Room above a focused view for the key badge on the line into the menu, as the web's FOCUS_HEADROOM. */
    const val FOCUS_HEADROOM = 17f

    /**
     * Fits [bounds] (dp) into a [width] × [height] px box. [focus] is the box
     * (dp) to keep in view when the map must pan, usually the current node.
     */
    fun fit(
        bounds: MapRect,
        focus: MapRect?,
        width: Float,
        height: Float,
        density: Float,
        minZoom: Float = MIN_ZOOM,
        maxZoom: Float = MAX_ZOOM,
    ): ViewFit {
        val w = bounds.width * density
        val h = bounds.height * density
        if (w <= 0f || h <= 0f || width <= 0f || height <= 0f) return ViewFit(1f, 0f, 0f)
        val scale = min(maxZoom, max(minZoom, min(width / w, height / h)))
        val unit = density * scale
        fun axis(box: Float, start: Float, extent: Float, focusCenter: Float?): Float {
            val content = extent * unit
            if (content <= box) return (box - content) / 2 - start * unit
            val centre = focusCenter ?: (start + extent / 2)
            val wanted = box / 2 - centre * unit
            return wanted.coerceIn(box - (start + extent) * unit, -start * unit)
        }
        return ViewFit(
            scale = scale,
            x = axis(width, bounds.left, bounds.width, focus?.centerX),
            y = axis(height, bounds.top, bounds.height, focus?.let { it.top + it.height / 2 }),
        )
    }

    /**
     * The last two rows of the path: the node the call is at, the row above
     * it, and everything in those rows and below, with headroom for a key
     * badge. The web's `focus = 'here'`, for a small box such as the phone's
     * person-answered moment. The whole map when no node is current. The
     * headroom stops at the bottom of the row above, so no sliver of a card
     * there shows at the top.
     */
    fun focusBounds(geometry: MapGeometry): MapRect {
        val here = geometry.nodes.firstOrNull { it.node.here } ?: return geometry.bounds
        val fromRow = here.cell.row - 1
        val boxes = geometry.nodes.filter { it.cell.row >= fromRow }.map { it.box } +
            geometry.stubs.filter { it.cell.row >= fromRow }.map { it.box }
        var union = boxes.first()
        for (box in boxes) union = union.union(box)
        val ringed = union.inflate(MapLayout.RING_MARGIN)
        val above = (geometry.nodes.filter { it.cell.row < fromRow }.map { it.box } +
            geometry.stubs.filter { it.cell.row < fromRow }.map { it.box })
            .maxOfOrNull { it.top + it.height }
        val top = maxOf(ringed.top - FOCUS_HEADROOM, above ?: Float.NEGATIVE_INFINITY)
        return MapRect(ringed.left, top, ringed.width, ringed.top + ringed.height - top)
    }

    /**
     * [fit] moved up so [bounds] (dp) starts at the top of the box when it
     * is shorter than the box, instead of centred: what is above the bounds
     * stays out of view, and the spare room goes below.
     */
    fun topAligned(fit: ViewFit, bounds: MapRect, density: Float): ViewFit {
        val top = bounds.top * density * fit.scale + fit.y
        return if (top > 0f) fit.copy(y = fit.y - top) else fit
    }
}
