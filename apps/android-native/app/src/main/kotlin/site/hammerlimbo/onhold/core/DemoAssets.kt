// The bundled demo assets written by scripts/export-android-demo.ts: the
// Recording and, for each of its events, the Map_View after that event. Pure
// Kotlin: the Android side passes in a way to open an asset by name.
package site.hammerlimbo.onhold.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import java.io.IOException
import java.io.InputStream

/** The Map_View after each event, index-aligned with the Recording's branches. */
@Serializable
data class DemoMapViews(
    val main: List<MapView>,
    val joined: List<MapView>,
    val missed: List<MapView>,
)

/** A demo asset that is missing or malformed. The message names the asset only. */
class DemoAssetException(message: String) : RuntimeException(message)

class DemoAssets private constructor(
    val recording: Recording,
    val mapViews: DemoMapViews,
) {
    /** The Map_View after the event at [index] of [branch]. */
    fun viewAt(branch: RecordingBranch, index: Int): MapView = views(branch)[index]

    fun views(branch: RecordingBranch): List<MapView> = when (branch) {
        RecordingBranch.Main -> mapViews.main
        RecordingBranch.Joined -> mapViews.joined
        RecordingBranch.Missed -> mapViews.missed
    }

    companion object {
        const val RECORDING = "demo/recording.json"
        const val MAP_VIEWS = "demo/map-views.json"

        // Strict on purpose: the assets come from our own exporter, so an
        // unknown key or event type means the models have drifted from the
        // TypeScript types, and decoding should fail rather than drop data.
        private val json = Json {
            ignoreUnknownKeys = false
            explicitNulls = true
        }

        /** Reads both assets through [open], which takes an asset name such as [RECORDING]. */
        fun load(open: (String) -> InputStream): DemoAssets =
            parse(read(RECORDING, open), read(MAP_VIEWS, open))

        fun parse(recordingJson: String, mapViewsJson: String): DemoAssets {
            val recording = decode<Recording>(RECORDING, recordingJson)
            val mapViews = decode<DemoMapViews>(MAP_VIEWS, mapViewsJson)
            val assets = DemoAssets(recording, mapViews)
            for (branch in RecordingBranch.entries) {
                val events = recording.entries(branch).size
                val views = assets.views(branch).size
                if (events != views) {
                    throw DemoAssetException(
                        "Demo asset $MAP_VIEWS has $views ${branch.name.lowercase()} views for $events events in $RECORDING",
                    )
                }
            }
            return assets
        }

        private fun read(name: String, open: (String) -> InputStream): String = try {
            open(name).use { it.readBytes().toString(Charsets.UTF_8) }
        } catch (e: IOException) {
            throw DemoAssetException("Demo asset $name could not be opened (${e.javaClass.simpleName})")
        }

        // The decoder's own message quotes the JSON input, so it is dropped
        // and only the asset's name is reported.
        private inline fun <reified T> decode(name: String, text: String): T = try {
            json.decodeFromString<T>(text)
        } catch (e: SerializationException) {
            throw DemoAssetException("Demo asset $name could not be parsed (${e.javaClass.simpleName})")
        } catch (e: IllegalArgumentException) {
            throw DemoAssetException("Demo asset $name could not be parsed (${e.javaClass.simpleName})")
        }
    }
}
