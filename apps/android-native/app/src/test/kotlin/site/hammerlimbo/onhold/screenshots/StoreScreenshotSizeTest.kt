package site.hammerlimbo.onhold.screenshots

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.DataInputStream
import java.io.File

/**
 * Every store screenshot in `apps/android-native/store/` has the exact pixel
 * size Google Play is given for its device: 1080×2160 for a phone,
 * 1224×2176 for a 7-inch tablet and 1602×2848 for a 10-inch tablet. The size
 * is read from the PNG header, so the check needs no image library.
 *
 * **Validates: Requirement 10.1**
 */
class StoreScreenshotSizeTest {
    private val store = File("../store")

    private val sizes = mapOf(
        "phone" to (1080 to 2160),
        "tablet-7" to (1224 to 2176),
        "tablet-10" to (1602 to 2848),
    )

    /** The width and height in a PNG's IHDR chunk, which always comes first. */
    private fun pngSize(file: File): Pair<Int, Int> = DataInputStream(file.inputStream().buffered()).use { input ->
        val signature = ByteArray(8).also { input.readFully(it) }
        assertTrue("${file.name} is not a PNG", signature.contentEquals(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10)))
        input.readInt() // the IHDR chunk's length
        val type = ByteArray(4).also { input.readFully(it) }
        assertEquals("${file.name}: IHDR", "IHDR", String(type, Charsets.US_ASCII))
        input.readInt() to input.readInt()
    }

    @Test
    fun everyScreenshotHasItsDevicesExactSize() {
        assertTrue("store/ is missing; record it with recordRoborazziDebug", store.isDirectory)
        for ((device, size) in sizes) {
            val shots = File(store, device).listFiles { file -> file.extension == "png" }.orEmpty()
            assertTrue("no $device screenshots", shots.isNotEmpty())
            for (shot in shots) assertEquals("$device/${shot.name}", size, pngSize(shot))
        }
        val stray = store.walkTopDown().filter { it.isFile && it.extension == "png" && it.parentFile?.name !in sizes.keys }.toList()
        assertTrue("screenshots outside a device folder: $stray", stray.isEmpty())
    }

    @Test
    fun everyDeviceHasTheSameStates() {
        val names = sizes.keys.map { device -> File(store, device).list().orEmpty().filter { it.endsWith(".png") }.sorted() }
        assertEquals(names.first(), names[1])
        assertEquals(names.first(), names[2])
    }
}
