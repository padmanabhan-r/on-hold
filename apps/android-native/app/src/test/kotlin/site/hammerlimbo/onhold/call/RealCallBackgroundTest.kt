package site.hammerlimbo.onhold.call

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.content.pm.ServiceInfo
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import site.hammerlimbo.onhold.OnHoldApplication

/** A real call in the background: the service type per kind of call, and the alert that the phone will ring. */
@RunWith(RobolectricTestRunner::class)
class RealCallBackgroundTest {
    private val app: OnHoldApplication = ApplicationProvider.getApplicationContext()

    @Test
    fun `the sample is a short service and a real call a data sync one, from Android 14`() {
        assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC, FGS_TYPE_DATA_SYNC)
        assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE, FGS_TYPE_SHORT_SERVICE)
        assertEquals(FGS_TYPE_DATA_SYNC, serviceTypeFor(CallKind.Real, 36))
        assertEquals(FGS_TYPE_SHORT_SERVICE, serviceTypeFor(CallKind.Sample, 36))
        assertEquals(0, serviceTypeFor(CallKind.Real, 33))
        assertTrue(BackgroundCallLimits.REAL_WAKE_LOCK_MS > BackgroundCallLimits.WAKE_LOCK_MS)
    }

    @Test
    fun `a person answering a real call says the phone will ring, loud, public and with no number`() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        CallNotifications.ensureChannels(app)
        CallNotifications.postPhoneWillRing(app)
        val posted: Notification = checkNotNull(shadowOf(app.getSystemService(NotificationManager::class.java)).getNotification(CallNotifications.PERSON_ID))
        assertEquals(CallNotifications.PERSON_CHANNEL, posted.channelId)
        assertEquals(Notification.CATEGORY_CALL, posted.category)
        assertEquals(Notification.VISIBILITY_PUBLIC, posted.visibility)
        val text = posted.extras.getCharSequence(Notification.EXTRA_TEXT).toString()
        assertEquals("Your phone will ring. Answer it and press 1 to join.", text)
        assertTrue("no digits but the key to press", text.filter(Char::isDigit) == "1")
        assertNotNull(posted.contentIntent)
        // Full screen only where the system lets the app use it.
        assertEquals(CallNotifications.canUseFullScreen(app), posted.fullScreenIntent != null)
    }

    @Test
    fun `the ongoing notification of a real call names the company and waits for a person`() {
        val ongoing = CallNotifications.ongoingReal(app, "Apple Support")
        assertEquals("On Hold is waiting for you", ongoing.extras.getCharSequence(Notification.EXTRA_TITLE).toString())
        assertEquals(
            "On the line with Apple Support. Your phone rings when a person answers.",
            ongoing.extras.getCharSequence(Notification.EXTRA_TEXT).toString(),
        )
        assertTrue(ongoing.flags and Notification.FLAG_ONGOING_EVENT != 0)
    }
}
