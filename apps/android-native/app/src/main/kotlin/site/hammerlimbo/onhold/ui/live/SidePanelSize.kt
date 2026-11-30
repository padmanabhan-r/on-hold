// How big the wide window's side panel and its hold timer are (DESIGN.md,
// "Window sizes"; the web's `--side-width` of 380 px in app.css). The panel
// takes 40% of the window between 264 and 380 dp, so the map always keeps the
// larger part: 348 dp to the panel's 264 at 612 dp (7-inch portrait), 481 to
// 320 at 801 dp (10-inch portrait), and 380 dp on any wider window
// (landscape). Pure Kotlin, so it is unit-tested.
package site.hammerlimbo.onhold.ui.live

/** Which of the type scale's timer styles the hold timer uses. */
enum class TimerSize {
    /** 72 sp: a phone, and a side panel too narrow for the wide timer. */
    Regular,

    /** 104 sp: a side panel with room for it. */
    Wide,

    /** 60 sp: a short window (700 dp or less), so the join panel keeps its room. */
    Short,
}

const val SIDE_PANEL_MIN = 264f
const val SIDE_PANEL_MAX = 380f
const val SIDE_PANEL_SHARE = 0.4f

/** The 104 sp timer ("00:00" is about 270 dp of it) needs this much panel. */
const val WIDE_TIMER_PANEL = 360f

/** The side panel's width in dp, for a window [windowWidth] dp wide. */
fun sidePanelWidth(windowWidth: Float): Float = (windowWidth * SIDE_PANEL_SHARE).coerceIn(SIDE_PANEL_MIN, SIDE_PANEL_MAX)

/** The hold timer in a side panel [panelWidth] dp wide, in a window [windowHeight] dp tall. */
fun sidePanelTimer(panelWidth: Float, windowHeight: Float): TimerSize = when {
    windowHeight <= SHORT_PHONE -> TimerSize.Short
    panelWidth >= WIDE_TIMER_PANEL -> TimerSize.Wide
    else -> TimerSize.Regular
}

/** The hold timer on a phone. */
fun phoneTimer(short: Boolean): TimerSize = if (short) TimerSize.Short else TimerSize.Regular
