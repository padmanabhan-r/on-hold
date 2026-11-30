// How the window's size classes arrange the app (DESIGN.md, "Window sizes";
// the start screen's shape brief, "Wide window"). Pure, so it is unit-tested.
package site.hammerlimbo.onhold.ui

import androidx.compose.material3.windowsizeclass.WindowHeightSizeClass
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass

/** How the start screen arranges its headline, preview and demo card. */
enum class StartLayout {
    /** One column, the demo card docked above the navigation bar. */
    Phone,

    /** One centred column up to about 600 dp: medium width, height not compact (7- and 10-inch portrait). */
    WideColumn,

    /** Headline and card beside the preview: expanded width, or any compact height (landscape). */
    TwoColumns,
}

/** How the live call screen arranges the map and its panels (Requirement 9.1). */
enum class LiveLayout {
    /** A phone: the map on top, the panels scrolling under it, the bottom band below. */
    Stacked,

    /**
     * A Wide_Window, portrait or landscape: the map fills the main area and the
     * timer, waveform, transcript, path and Join sit in a side panel behind a
     * vertical seam. Full screen like the phone's, with no navigation rail.
     */
    SidePanel,
}

/** The arrangement the app uses for one window. */
data class AppWindow(
    /** A Wide_Window (medium or expanded width): a navigation rail instead of a bar. */
    val wide: Boolean,
    val start: StartLayout,
    val live: LiveLayout,
)

fun appWindow(width: WindowWidthSizeClass, height: WindowHeightSizeClass): AppWindow = AppWindow(
    wide = width != WindowWidthSizeClass.Compact,
    live = if (width == WindowWidthSizeClass.Compact) LiveLayout.Stacked else LiveLayout.SidePanel,
    start = when {
        height == WindowHeightSizeClass.Compact || width == WindowWidthSizeClass.Expanded -> StartLayout.TwoColumns
        width == WindowWidthSizeClass.Medium -> StartLayout.WideColumn
        else -> StartLayout.Phone
    },
)

/**
 * The demo card docks at the bottom of a phone's start screen unless the font
 * size has made it taller than [DOCK_LIMIT] of the room it sits in; then it
 * scrolls with the rest, so it can never crowd out the screen.
 */
fun shouldDock(cardHeightPx: Int, roomHeightPx: Int): Boolean = cardHeightPx <= roomHeightPx * DOCK_LIMIT

const val DOCK_LIMIT = 0.4f
