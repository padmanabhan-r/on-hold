package site.hammerlimbo.onhold.call

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.DemoAssets
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.Recording
import site.hammerlimbo.onhold.core.RecordingEntry
import java.io.File

/**
 * The service's pure rules (Requirements 6.1, 6.2): when "A person answered"
 * is posted or taken down, and that the bundled demo call fits inside the
 * shortService limit and the wake lock's timeout.
 */
class BackgroundCallTest {
    private val recording = DemoAssets.load { File("src/main/assets", it).inputStream() }.recording

    @Test
    fun aPersonAnsweringIsAnnouncedOnlyWhenTheAppIsNotOnScreen() {
        val person = CallEventBody.PersonDetected(0.9)
        assertEquals(PersonAlert.Post, personAlertFor(person, appVisible = false))
        assertEquals(PersonAlert.Keep, personAlertFor(person, appVisible = true))
    }

    @Test
    fun joiningOrEndingTakesTheAlertDown() {
        for (visible in listOf(true, false)) {
            assertEquals(PersonAlert.Cancel, personAlertFor(CallEventBody.UserJoined, visible))
            for (status in FinalCallStatus.entries) {
                assertEquals(PersonAlert.Cancel, personAlertFor(CallEventBody.CallEnded(status), visible))
            }
        }
    }

    @Test
    fun everyOtherEventLeavesTheAlertAlone() {
        val others = recording.main.map { it.event }.filter {
            it !is CallEventBody.PersonDetected && it != CallEventBody.UserJoined && it !is CallEventBody.CallEnded
        }
        assertTrue(others.isNotEmpty())
        for (event in others) assertEquals(event.toString(), PersonAlert.Keep, personAlertFor(event, false))
    }

    @Test
    fun theDemoCallFitsInsideTheShortServiceAndTheWakeLock() {
        // Person at 50 s, its 30 s window to 80 s, then the joined ending's 6.5 s.
        assertEquals(86_500L, BackgroundCallLimits.longestCallMs(recording))
        assertTrue(BackgroundCallLimits.longestCallMs(recording) < BackgroundCallLimits.WAKE_LOCK_MS)
        assertTrue(BackgroundCallLimits.WAKE_LOCK_MS <= BackgroundCallLimits.SHORT_SERVICE_MS)
        assertEquals(180_000L, BackgroundCallLimits.SHORT_SERVICE_MS)
    }

    @Test
    fun theLongestCallFollowsTheLastMainEntryWhenItComesAfterTheWindow() {
        fun entry(at: Long, event: CallEventBody) = RecordingEntry(at, event)
        val ended = CallEventBody.CallEnded(FinalCallStatus.Ended)
        val late = Recording(
            companyId = "demo-helpline",
            main = listOf(entry(0, CallEventBody.PersonDetected(1.0)), entry(40_000, CallEventBody.OnHold)),
            joined = listOf(entry(0, CallEventBody.UserJoined), entry(2_000, ended)),
            missed = listOf(entry(3_000, ended)),
        )
        assertEquals(43_000L, BackgroundCallLimits.longestCallMs(late))
        val noPerson = late.copy(main = listOf(entry(0, CallEventBody.OnHold), entry(10_000, CallEventBody.OnHold)))
        assertEquals(13_000L, BackgroundCallLimits.longestCallMs(noPerson))
    }
}
