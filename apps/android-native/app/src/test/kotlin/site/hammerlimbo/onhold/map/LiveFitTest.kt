package site.hammerlimbo.onhold.map

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** **Validates: Requirements 5.1** (the map stays the readable hero as it grows). */
class LiveFitTest {
    private val density = 2f

    @Test
    fun aSmallMapIsCentredAndNeverZoomedPastTheCap() {
        val bounds = MapRect(0f, 0f, 100f, 50f)
        val fit = LiveFit.fit(bounds, null, 1000f, 1000f, density)
        assertEquals(LiveFit.MAX_ZOOM, fit.scale)
        val unit = density * fit.scale
        assertEquals((1000f - 100f * unit) / 2, fit.x, 0.01f)
        assertEquals((1000f - 50f * unit) / 2, fit.y, 0.01f)
    }

    @Test
    fun aMapThatFitsIsShownWhole() {
        val bounds = MapRect(-20f, -10f, 400f, 300f)
        val fit = LiveFit.fit(bounds, null, 720f, 1600f, density)
        assertEquals(0.9f, fit.scale, 0.001f)
        val unit = density * fit.scale
        assertEquals(0f, fit.x + bounds.left * unit, 0.01f)
        assertEquals(720f, fit.x + bounds.right * unit, 0.01f)
    }

    @Test
    fun aMapTooWideToReadPansToTheCurrentNodeWithoutOpeningAnEdge() {
        val bounds = MapRect(0f, 0f, 1000f, 200f)
        val width = 600f
        val here = MapRect(700f, 100f, 100f, 56f)
        val fit = LiveFit.fit(bounds, here, width, 2000f, density)
        assertEquals(LiveFit.MIN_ZOOM, fit.scale)
        val unit = density * fit.scale
        val hereLeft = fit.x + here.left * unit
        val hereRight = fit.x + here.right * unit
        assertTrue("the current node is in view", hereLeft >= 0f && hereRight <= width)
        // At the far edge the pan stops at the map's own edge.
        val edge = LiveFit.fit(bounds, MapRect(950f, 0f, 50f, 50f), width, 2000f, density)
        assertEquals(width, edge.x + bounds.right * unit, 0.01f)
    }

    @Test
    fun theFocusedViewTakesTheLastTwoRows() {
        val assets = site.hammerlimbo.onhold.core.loadBundledAssets()
        val geometry = MapLayout.layout(assets.mapViews.main.last())
        val here = geometry.nodes.single { it.node.here }
        val focus = LiveFit.focusBounds(geometry)
        assertTrue(focus.top < here.box.top - MapLayout.CELL_HEIGHT + MapLayout.NODE_HEIGHT)
        assertTrue(focus.bottom >= here.box.bottom)
        assertTrue(focus.top > geometry.bounds.top)
    }
}
