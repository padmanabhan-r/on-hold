package site.hammerlimbo.onhold.ui.start

import org.junit.Assert.assertEquals
import org.junit.Test

class NotificationAccessTest {
    @Test
    fun android12AndLowerNeedsNoPermission() {
        assertEquals(NotificationAccess.NotNeeded, notificationAccess(sdkInt = 32, granted = true, asked = false))
        assertEquals(NotificationAccess.NotNeeded, notificationAccess(sdkInt = 26, granted = true, asked = true))
    }

    @Test
    fun android13AsksOnceThenReportsTheAnswer() {
        assertEquals(NotificationAccess.NotAsked, notificationAccess(sdkInt = 33, granted = false, asked = false))
        assertEquals(NotificationAccess.Denied, notificationAccess(sdkInt = 33, granted = false, asked = true))
        assertEquals(NotificationAccess.Granted, notificationAccess(sdkInt = 36, granted = true, asked = true))
        // Granted in settings without ever being asked in the app.
        assertEquals(NotificationAccess.Granted, notificationAccess(sdkInt = 36, granted = true, asked = false))
    }
}
