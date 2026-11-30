package site.hammerlimbo.onhold.ui.start

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PhoneMapPlanTest {
    private val sizes = intArrayOf(40, 34, 28, 22)

    /** Each headline step down frees 50 px for the map. */
    private fun room(atLargest: Int): (Int) -> Int = { size -> atLargest + (40 - size) / 6 * 50 }

    private fun plan(atLargest: Int) = phoneMapPlan(sizes, room(atLargest), comfort = 240, floor = 88, scrollingMap = 160, max = 360)

    @Test
    fun largestHeadlineThatLeavesComfortWins() {
        val p = plan(atLargest = 150)
        assertEquals(28, p.headlineSp)
        assertEquals(250, p.map)
        assertFalse(p.scrolls)
    }

    @Test
    fun tallRoomCapsTheMapAndCentresIt() {
        val p = plan(atLargest = 460)
        assertEquals(40, p.headlineSp)
        assertEquals(360, p.map)
        assertEquals(50, p.spare)
    }

    @Test
    fun shortRoomTakesTheSmallestHeadlineAndAWholeSmallMap() {
        val p = plan(atLargest = -40)
        assertEquals(22, p.headlineSp)
        assertEquals(110, p.map)
        assertFalse(p.scrolls)
    }

    @Test
    fun belowTheFloorTheColumnScrolls() {
        val p = plan(atLargest = -100)
        assertEquals(22, p.headlineSp)
        assertTrue(p.scrolls)
        assertEquals(160, p.map)
        assertEquals(0, p.spare)
    }
}
