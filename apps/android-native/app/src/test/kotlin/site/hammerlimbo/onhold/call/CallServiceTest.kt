package site.hammerlimbo.onhold.call

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import site.hammerlimbo.onhold.MainActivity
import site.hammerlimbo.onhold.OnHoldApplication
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.FinalCallStatus
import java.time.Duration

/**
 * CallService on Robolectric (SDK 36), with the app's real CallSession running
 * the bundled Recording on the main looper. Moving the looper's clock moves
 * the replay: person_detected at 50 s, the last main entry at 51 s, the
 * Join_Window to 80 s, the missed ending's call_ended at 84 s.
 *
 * **Validates: Requirements 6.1, 6.2, 6.5**
 */
@RunWith(RobolectricTestRunner::class)
class CallServiceTest {
    private val app: OnHoldApplication = ApplicationProvider.getApplicationContext()
    private val session get() = app.callSession
    private val notifications get() = shadowOf(app.getSystemService(NotificationManager::class.java))

    @Before
    fun startOnTheMainLooper() {
        // Every delivery is a Handler message on the main looper, timed by its clock.
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun advance(ms: Long) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms))

    /** Starts the demo call, then the service for it, as the demo card's tap does. */
    private fun startCall(): CallService {
        assertNotNull(session.start())
        val service = Robolectric.buildService(CallService::class.java).create().get()
        service.onStartCommand(null, 0, 1)
        shadowOf(Looper.getMainLooper()).idle()
        return service
    }

    private fun callEnds() = session.delivered.filter { it.event is CallEventBody.CallEnded }

    private fun personAlert(): Notification? = notifications.getNotification(CallNotifications.PERSON_ID)

    @Test
    fun aPersonAnsweringIsPostedOnItsOwnLoudChannelOnTheLockScreen() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val service = startCall()
        assertEquals(CallNotifications.ONGOING_CHANNEL, shadowOf(service).lastForegroundNotification?.channelId)

        advance(49_000)
        assertNull("nothing before a person answers", personAlert())

        advance(1_500)
        val posted = checkNotNull(personAlert())
        assertEquals(CallNotifications.PERSON_CHANNEL, posted.channelId)
        assertEquals(Notification.VISIBILITY_PUBLIC, posted.visibility)
        assertNull("no full-screen intent", posted.fullScreenIntent)
        assertNotNull(posted.contentIntent)
        val channel = app.getSystemService(NotificationManager::class.java).getNotificationChannel(CallNotifications.PERSON_CHANNEL)
        assertEquals(NotificationManager.IMPORTANCE_HIGH, channel.importance)
        assertTrue(channel.shouldVibrate())
        assertNotNull(channel.sound)

        // Its one action is Join, which opens the live call and joins.
        val join = posted.actions.single()
        assertEquals("Join (simulated)", join.title.toString())
        val opened = shadowOf(join.actionIntent).savedIntent
        assertEquals(MainActivity::class.java.name, opened.component?.className)
        assertTrue(CallNotifications.joinsLiveCall(opened))
        assertTrue(CallNotifications.opensLiveCall(shadowOf(posted.contentIntent).savedIntent))
        assertFalse(CallNotifications.joinsLiveCall(shadowOf(posted.contentIntent).savedIntent))

        // Joining takes it down once user_joined is delivered, after the last main entry at 51 s;
        // the call then ends on its own and the service stops.
        assertTrue(session.join())
        advance(1_000)
        assertTrue(session.delivered.any { it.event == CallEventBody.UserJoined })
        assertNull(personAlert())
        advance(10_000)
        assertEquals(listOf(CallEventBody.CallEnded(FinalCallStatus.Ended)), callEnds().map { it.event })
        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    @Test
    fun aPersonAnsweringIsPostedWithTheAppOnScreenToo() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val activity = Robolectric.buildActivity(MainActivity::class.java).setup()
        startCall()
        advance(51_000)
        assertNotNull(personAlert())
        activity.close()
    }

    @Test
    fun theJoinActionOpensTheLiveCallAndJoins() {
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        startCall()
        advance(51_000)
        val joinIntent = shadowOf(checkNotNull(personAlert()).actions.single().actionIntent).savedIntent

        val activity = Robolectric.buildActivity(MainActivity::class.java, Intent(joinIntent)).setup()
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue(session.state.value.joinRequested)
        assertTrue(session.delivered.any { it.event == CallEventBody.UserJoined })
        assertNull(personAlert())
        activity.close()
    }

    @Test
    fun aDeniedPermissionStillLetsTheReplayFinish() {
        shadowOf(app).denyPermissions(Manifest.permission.POST_NOTIFICATIONS)
        val service = startCall()

        advance(51_000)
        assertNull(personAlert())
        assertTrue(session.delivered.any { it.event is CallEventBody.PersonDetected })

        // Nobody joins: the window runs out at 80 s and the missed ending ends the call.
        advance(40_000)
        assertEquals(listOf(CallEventBody.CallEnded(FinalCallStatus.Missed)), callEnds().map { it.event })
        assertNull(session.liveCallId.value)
        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    @Test
    fun theTimeoutEndsTheCallOnceAndStopsTheService() {
        val service = startCall()
        advance(20_000)
        assertFalse(shadowOf(service).isStoppedBySelf)

        service.onTimeout(1)
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals(listOf(CallEventBody.CallEnded(FinalCallStatus.Ended)), callEnds().map { it.event })
        assertTrue(shadowOf(service).isStoppedBySelf)

        // Nothing arrives after it, however long the Recording would have run.
        val count = session.delivered.size
        advance(120_000)
        assertEquals(count, session.delivered.size)
        assertEquals(CallEventBody.CallEnded(FinalCallStatus.Ended), session.delivered.last().event)
    }
}
