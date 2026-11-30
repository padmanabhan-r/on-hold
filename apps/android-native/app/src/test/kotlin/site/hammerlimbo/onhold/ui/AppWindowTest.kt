package site.hammerlimbo.onhold.ui

import androidx.compose.material3.windowsizeclass.WindowHeightSizeClass
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppWindowTest {
    @Test
    fun phonePortraitUsesTheBarAndTheDockedPhoneLayout() {
        val window = appWindow(WindowWidthSizeClass.Compact, WindowHeightSizeClass.Expanded)
        assertFalse(window.wide)
        assertEquals(StartLayout.Phone, window.start)
    }

    @Test
    fun tabletPortraitIsAWideWindowWithOneCentredColumn() {
        // 7-inch (612 dp) and 10-inch (801 dp) portrait are both medium width.
        val window = appWindow(WindowWidthSizeClass.Medium, WindowHeightSizeClass.Expanded)
        assertTrue(window.wide)
        assertEquals(StartLayout.WideColumn, window.start)
    }

    @Test
    fun expandedWidthOrCompactHeightUsesTwoColumns() {
        assertEquals(StartLayout.TwoColumns, appWindow(WindowWidthSizeClass.Expanded, WindowHeightSizeClass.Medium).start)
        // A phone in landscape: medium width, compact height.
        val landscape = appWindow(WindowWidthSizeClass.Medium, WindowHeightSizeClass.Compact)
        assertTrue(landscape.wide)
        assertEquals(StartLayout.TwoColumns, landscape.start)
    }

    @Test
    fun theLiveCallStacksOnAPhoneAndUsesTheSidePanelOnEveryWideWindow() {
        for (height in listOf(WindowHeightSizeClass.Compact, WindowHeightSizeClass.Medium, WindowHeightSizeClass.Expanded)) {
            assertEquals(LiveLayout.Stacked, appWindow(WindowWidthSizeClass.Compact, height).live)
            // 7- and 10-inch portrait (medium), tablet landscape (expanded) and phone landscape (medium, compact height).
            assertEquals(LiveLayout.SidePanel, appWindow(WindowWidthSizeClass.Medium, height).live)
            assertEquals(LiveLayout.SidePanel, appWindow(WindowWidthSizeClass.Expanded, height).live)
        }
    }

    @Test
    fun theCardDocksUpToFortyPercentOfTheRoom() {
        assertTrue(shouldDock(cardHeightPx = 400, roomHeightPx = 1000))
        assertFalse(shouldDock(cardHeightPx = 401, roomHeightPx = 1000))
        // Before the card is measured it counts as docked.
        assertTrue(shouldDock(cardHeightPx = 0, roomHeightPx = 1000))
    }
}
