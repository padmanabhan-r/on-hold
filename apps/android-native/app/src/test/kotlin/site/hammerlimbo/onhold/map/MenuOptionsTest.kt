package site.hammerlimbo.onhold.map

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * The same cases as packages/protocol/test/menu-options.test.ts, so the map
 * places and labels options exactly as the web does.
 */
class MenuOptionsTest {
    private fun options(vararg pairs: Pair<String, String>) = pairs.map { MenuOption(it.first, it.second) }

    @Test
    fun readsTheCobwebLaneMainMenu() {
        assertEquals(
            options(
                "1" to "Report a power cut or flickering lights",
                "2" to "Billing and refunds",
                "3" to "Your meter is moving on its own",
            ),
            MenuOptions.parse(
                "To report a power cut or flickering lights, press 1. For billing and refunds, press 2. " +
                    "If your meter is moving on its own, press 3.",
            ),
        )
    }

    @Test
    fun readsTheBillingMenuIgnoringItsIntroduction() {
        assertEquals(
            options(
                "1" to "A refund",
                "2" to "Pay a bill",
                "3" to "A bill sent to a former resident who still haunts the house",
            ),
            MenuOptions.parse(
                "Billing and refunds. For a refund, press 1. To pay a bill, press 2. " +
                    "For a bill sent to a former resident who still haunts the house, press 3.",
            ),
        )
    }

    @Test
    fun readsPressNForXAndMixedPatternsInTheOrderHeard() {
        assertEquals(
            options("1" to "New orders", "2" to "Change an order", "3" to "You have a complaint", "9" to "Hear this again"),
            MenuOptions.parse(
                "Press 1 for new orders. To change an order, press 2. If you have a complaint, press 3, or press 9 to hear this again.",
            ),
        )
    }

    @Test
    fun readsSeveralOptionsInOneSentence() {
        assertEquals(options("1" to "Sales", "2" to "Support"), MenuOptions.parse("For sales, press 1 or for support, press 2."))
    }

    @Test
    fun readsZeroStarHashAndSpokenKeys() {
        assertEquals(options("0" to "Speak to an operator"), MenuOptions.parse("Press 0 to speak to an operator."))
        assertEquals(
            options("*" to "Repeat this menu", "#" to "The main menu", "9" to "Stock"),
            MenuOptions.parse("To repeat this menu, press star. Press the pound key for the main menu. For stock, press nine."),
        )
    }

    @Test
    fun keepsOneOptionWhenTheSameKeyAndLabelAreHeardTwice() {
        assertEquals(options("1" to "Sales"), MenuOptions.parse("For sales, press 1. For sales, press 1."))
    }

    @Test
    fun returnsNothingForAPromptWithNoOptions() {
        assertEquals(emptyList<MenuOption>(), MenuOptions.parse("Thank you for calling. Your call may be recorded."))
        assertEquals(emptyList<MenuOption>(), MenuOptions.parse(""))
    }

    @Test
    fun returnsNothingWhenNotSure() {
        for (text in listOf(
            "For sales, press 1. For support, press 1.",
            "Press 1 for sales, 2 for support, 3 for billing.",
            "For sales or to pay, press 1.",
            "Please press a key to continue.",
            "For sales, press 1. Otherwise stay on the line and press when ready.",
        )) {
            assertEquals(text, emptyList<MenuOption>(), MenuOptions.parse(text))
        }
    }
}
