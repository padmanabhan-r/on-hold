package site.hammerlimbo.onhold.map

import org.junit.Assert.assertEquals
import org.junit.Test
import site.hammerlimbo.onhold.core.loadBundledAssets

class NodeNamesTest {
    private val views = loadBundledAssets().mapViews

    @Test
    fun namesTheDemoMapAsTheWebDoes() {
        // Main entry 9 is on hold in the refund queue; 13 is the person answering.
        val onHold = NodeNames.of(views.main[9]).values.toList()
        assertEquals(listOf("Call start", "Main menu", "Billing and refunds", "Refund queue"), onHold)
        assertEquals("Person", NodeNames.of(views.main[13]).values.last())
    }

    @Test
    fun shortLabelsEndOnAWholeWord() {
        assertEquals("Report a power cut", NodeNames.shortLabel("Report a power cut or flickering lights"))
        assertEquals("Your meter is moving", NodeNames.shortLabel("Your meter is moving on its own"))
        assertEquals("Pay a bill", NodeNames.shortLabel("Pay a bill"))
        assertEquals("A bill sent", NodeNames.shortLabel("A bill sent to a former resident who still haunts the house"))
    }
}
