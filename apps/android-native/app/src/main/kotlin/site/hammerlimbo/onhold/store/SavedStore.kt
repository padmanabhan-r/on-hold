// What the app keeps on the phone (Requirements 7.1, 7.2): the menu each
// finished call worked through, keyed by company, and a record of each call.
// One DataStore file of kotlinx JSON. A file that can't be read is replaced by
// an empty state rather than crashing the Saved screen. No phone number and no
// transcript is stored: a record holds the path's menu words, the outcome, the
// hold time and the summary.
package site.hammerlimbo.onhold.store

import androidx.datastore.core.CorruptionException
import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.core.Serializer
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.MapView
import site.hammerlimbo.onhold.core.PathStep
import java.io.File
import java.io.InputStream
import java.io.OutputStream

/** The last menu a call to [companyId] worked through. [savedAt] is wall-clock ms. */
@Serializable
data class SavedMenu(
    val companyId: String,
    val mapView: MapView,
    val savedAt: Long,
    /** A real company's name, as the server listed it; null for the sample's fictional company. */
    val companyName: String? = null,
)

/**
 * One finished call. [id] is unique per call, [startedAt] wall-clock ms,
 * [path] "The path so far" as the call ended, [mapView] its map then,
 * [joined] whether the user joined (simulated in this version), and
 * [summary] the end-of-call summary once it has arrived.
 */
@Serializable
data class CallRecord(
    val id: String,
    val startedAt: Long,
    val companyId: String,
    val outcome: FinalCallStatus,
    val holdSeconds: Int,
    val path: List<PathStep>,
    val summary: String? = null,
    val joined: Boolean = false,
    val mapView: MapView? = null,
    /** A real call to a real company (false: the sample). */
    val real: Boolean = false,
    /** The company's name, as the server listed it (real calls). */
    val companyName: String? = null,
    /** How long the call ran, start to end, in whole seconds (both kinds from 1 Dec 2026; older sample records have none). */
    val lengthSeconds: Int? = null,
    /** A person answered (null on records kept before this was recorded). */
    val answered: Boolean? = null,
    /** The user ended the call themselves (null on older records). */
    val endedByYou: Boolean? = null,
)

@Serializable
data class SavedState(
    /** One per company, most recently saved last. */
    val menus: List<SavedMenu> = emptyList(),
    /** Oldest first, at most [MAX_CALLS]. */
    val calls: List<CallRecord> = emptyList(),
) {
    /** Keeps one menu per company: saving a company again replaces its menu. */
    fun withMenu(menu: SavedMenu): SavedState =
        copy(menus = menus.filterNot { it.companyId == menu.companyId } + menu)

    /** Adds [call], or replaces the record with the same ID in place, keeping the newest [MAX_CALLS]. */
    fun withCall(call: CallRecord): SavedState {
        val index = calls.indexOfFirst { it.id == call.id }
        val next = if (index < 0) calls + call else calls.toMutableList().also { it[index] = call }
        return copy(calls = next.takeLast(MAX_CALLS))
    }

    companion object {
        /** As the web's MAX_PAST_CALLS. */
        const val MAX_CALLS = 50
    }
}

private val StoreJson = Json { ignoreUnknownKeys = true }

/** Reads and writes [SavedState] as JSON. A file that doesn't parse is a [CorruptionException]. */
object SavedStateSerializer : Serializer<SavedState> {
    override val defaultValue: SavedState = SavedState()

    override suspend fun readFrom(input: InputStream): SavedState = try {
        StoreJson.decodeFromString(SavedState.serializer(), input.readBytes().decodeToString())
    } catch (error: SerializationException) {
        throw CorruptionException("The saved state can't be read", error)
    } catch (error: IllegalArgumentException) {
        throw CorruptionException("The saved state can't be read", error)
    }

    override suspend fun writeTo(t: SavedState, output: OutputStream) {
        output.write(StoreJson.encodeToString(SavedState.serializer(), t).encodeToByteArray())
    }
}

class SavedStore(private val dataStore: DataStore<SavedState>) {
    /** The saved menus and calls, as they change. */
    val state: Flow<SavedState> = dataStore.data

    suspend fun current(): SavedState = dataStore.data.first()

    suspend fun saveMenu(menu: SavedMenu) {
        dataStore.updateData { it.withMenu(menu) }
    }

    suspend fun saveCall(call: CallRecord) {
        dataStore.updateData { it.withCall(call) }
    }

    /** Forgets every saved menu and past call. */
    suspend fun forgetAll() {
        dataStore.updateData { SavedState() }
    }

    companion object {
        /**
         * A store on [file], whose reads and writes run in [scope]. Only one
         * store may be open on a file at a time; cancel [scope] to close it.
         */
        fun open(file: File, scope: CoroutineScope): SavedStore = SavedStore(
            DataStoreFactory.create(
                serializer = SavedStateSerializer,
                corruptionHandler = ReplaceFileCorruptionHandler { SavedState() },
                scope = scope,
                produceFile = { file },
            ),
        )
    }
}
