package site.hammerlimbo.onhold.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.File

/**
 * The bundled demo assets parse into the Kotlin models, and the Map_View
 * arrays are index-aligned with the Recording (Requirements 2.1, 2.2).
 * Plain JVM: the files are read from src/main/assets (Gradle runs unit tests
 * from the module directory).
 */
class DemoAssetsTest {
    private val assetDir = File("src/main/assets")
    private val assets = DemoAssets.load { name -> File(assetDir, name).inputStream() }
    private val recording = assets.recording

    @Test
    fun bothAssetsParse() {
        assertEquals("demo-helpline", recording.companyId)
        assertTrue(recording.main.isNotEmpty())
        assertTrue(recording.joined.isNotEmpty())
        assertTrue(recording.missed.isNotEmpty())
        assertEquals(CallEventBody.CallStarted("demo-helpline", "refunds"), recording.main.first().event)
    }

    @Test
    fun viewsAreIndexAlignedWithTheRecording() {
        for (branch in RecordingBranch.entries) {
            assertEquals("$branch length", recording.entries(branch).size, assets.views(branch).size)
        }
        assertEquals(15, recording.main.size)
        assertEquals(3, recording.joined.size)
        assertEquals(3, recording.missed.size)
    }

    @Test
    fun everyViewBelongsToTheRecordingsCompany() {
        for (branch in RecordingBranch.entries) {
            for (view in assets.views(branch)) assertEquals(recording.companyId, view.companyId)
        }
    }

    @Test
    fun offsetsNeverGoBackwards() {
        for (branch in RecordingBranch.entries) {
            val offsets = recording.entries(branch).map { it.offsetMs }
            assertEquals("$branch offsets", offsets.sorted(), offsets)
        }
    }

    @Test
    fun theEndingsEndAsTheirNamesSay() {
        assertEquals(CallEventBody.UserJoined, recording.joined.first().event)
        assertEquals(
            CallEventBody.CallEnded(FinalCallStatus.Ended),
            recording.joined.firstNotNullOf { it.event as? CallEventBody.CallEnded },
        )
        assertEquals(
            CallEventBody.CallEnded(FinalCallStatus.Missed),
            recording.missed.firstNotNullOf { it.event as? CallEventBody.CallEnded },
        )
    }

    @Test
    fun theMapGrowsAsMenusAreHeard() {
        // Before the first menu is heard nothing is active and the path is empty.
        val first = assets.viewAt(RecordingBranch.Main, 0)
        assertTrue(first.activePath().isEmpty())

        // At the person, the path reads as the web's Map_List does.
        val personIndex = recording.main.indexOfFirst { it.event is CallEventBody.PersonDetected }
        val path = assets.viewAt(RecordingBranch.Main, personIndex).activePath()
        assertEquals(
            listOf(MapViewAction.Connect, MapViewAction.Key("2"), MapViewAction.Key("1")),
            path.map { it.action },
        )
        assertEquals(OutcomeKind.Person, path.last().heard.outcome)
        assertTrue(path.last().heard.here)
    }

    @Test
    fun aMismatchedViewCountIsRejected() {
        val recordingJson = File(assetDir, DemoAssets.RECORDING).readText()
        val shortViews = """{"main":[],"joined":[],"missed":[]}"""
        val error = expectAssetError { DemoAssets.parse(recordingJson, shortViews) }
        assertTrue(error.contains(DemoAssets.MAP_VIEWS))
    }

    @Test
    fun aParseErrorNamesTheAssetAndNotItsContents() {
        val secretish = "THIS-TEXT-MUST-NOT-APPEAR"
        val badRecording = """{"companyId":"$secretish","main":[{"offsetMs":0,"event":{"type":"teleport"}}],"joined":[],"missed":[]}"""
        val viewsJson = File(assetDir, DemoAssets.MAP_VIEWS).readText()
        val error = expectAssetError { DemoAssets.parse(badRecording, viewsJson) }
        assertTrue(error, error.contains(DemoAssets.RECORDING))
        assertFalse(error, error.contains(secretish))
        assertFalse(error, error.contains("teleport"))
    }

    @Test
    fun aMissingAssetNamesTheAsset() {
        val error = expectAssetError { DemoAssets.load { name -> File("no-such-dir", name).inputStream() } }
        assertTrue(error, error.contains(DemoAssets.RECORDING))
    }

    private fun expectAssetError(block: () -> Unit): String {
        try {
            block()
        } catch (e: DemoAssetException) {
            val message = e.message
            assertNotNull(message)
            return message!!
        }
        fail("expected a DemoAssetException")
        error("unreachable")
    }
}
