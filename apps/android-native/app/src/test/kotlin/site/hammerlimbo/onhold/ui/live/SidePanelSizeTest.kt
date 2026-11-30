package site.hammerlimbo.onhold.ui.live

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SidePanelSizeTest {
    @Test
    fun thePanelIsFortyPercentBetween264And380() {
        assertEquals(264f, sidePanelWidth(600f)) // the narrowest medium width
        assertEquals(264f, sidePanelWidth(612f)) // 7-inch portrait
        assertEquals(320.4f, sidePanelWidth(801f), 0.01f) // 10-inch portrait
        assertEquals(380f, sidePanelWidth(1_088f)) // 7-inch landscape
        assertEquals(380f, sidePanelWidth(1_424f)) // 10-inch landscape
    }

    @Test
    fun theMapAlwaysKeepsTheLargerPart() {
        for (width in 600..2_000 step 7) {
            val panel = sidePanelWidth(width.toFloat())
            // The map's share, after the 14 dp seam.
            assertTrue("at $width dp", width - panel - 14f > panel)
        }
    }

    @Test
    fun theTimerFitsThePanel() {
        assertEquals(TimerSize.Regular, sidePanelTimer(sidePanelWidth(612f), 1_088f))
        assertEquals(TimerSize.Regular, sidePanelTimer(sidePanelWidth(801f), 1_424f))
        assertEquals(TimerSize.Wide, sidePanelTimer(sidePanelWidth(1_424f), 801f))
        // Phone landscape: short, so the join panel keeps its room.
        assertEquals(TimerSize.Short, sidePanelTimer(sidePanelWidth(915f), 412f))
        assertEquals(TimerSize.Short, phoneTimer(short = true))
        assertEquals(TimerSize.Regular, phoneTimer(short = false))
    }
}
