// A real call, followed over the App_Socket: the Kotlin counterpart of the web's
// LiveSource. It starts the call with the server's start request, asks for the
// call's events with `resume`, reconnects after a lost connection and resumes
// after the last sequence number delivered, and drops a malformed, repeated or
// out-of-order event (asking again from the last one delivered). Each event's
// server time is moved onto this session's clock by the skew measured at the
// first event, so the hold timer and the join countdown tick on the phone's
// own clock. Only the session's thread (the main thread in the app) touches it.
package site.hammerlimbo.onhold.live

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import site.hammerlimbo.onhold.call.CallHost
import site.hammerlimbo.onhold.call.CallKind
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallProgress
import site.hammerlimbo.onhold.core.CallScreenState
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.core.ListenChunk
import site.hammerlimbo.onhold.core.LiveEvents
import site.hammerlimbo.onhold.map.LiveMapTracker
import site.hammerlimbo.onhold.map.LivePathView
import site.hammerlimbo.onhold.net.ServerApi
import site.hammerlimbo.onhold.net.StartRequest
import site.hammerlimbo.onhold.net.StartResult

enum class Connection { Idle, Connecting, Connected, Reconnecting }

class LiveCallSession(
    private val api: ServerApi?,
    private val connector: SocketConnector,
    private val scope: CoroutineScope,
    private val clock: Clock,
    private val tickMs: Long? = TICK_MS,
) : CallHost {
    override val kind: CallKind = CallKind.Real

    private val json = Json { ignoreUnknownKeys = true }
    private var pathView = LivePathView()
    private var progress = CallProgress.start(pathView.startView())
    private val _state = MutableStateFlow(progress.screenAt(clock.millis()))
    override val state: StateFlow<CallScreenState> = _state.asStateFlow()

    private val _liveCallId = MutableStateFlow<String?>(null)
    override val liveCallId: StateFlow<String?> = _liveCallId.asStateFlow()

    private val _connection = MutableStateFlow(Connection.Idle)
    val connection: StateFlow<Connection> = _connection.asStateFlow()

    private val _listening = MutableStateFlow(false)
    /** Whether Listen in is on for this call. */
    val listening: StateFlow<Boolean> = _listening.asStateFlow()

    private val _audio = MutableSharedFlow<ListenChunk>(extraBufferCapacity = 64, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    /** Listen in's audio, as it arrives. */
    val audio: SharedFlow<ListenChunk> = _audio.asSharedFlow()

    private val _events = MutableSharedFlow<DeliveredEvent>(extraBufferCapacity = 64)
    /** Each event as it is delivered. */
    override val events: SharedFlow<DeliveredEvent> = _events.asSharedFlow()

    private val _delivered = mutableListOf<DeliveredEvent>()
    override val delivered: List<DeliveredEvent> get() = _delivered.toList()

    /** The company the call is to, as the start screen named it. */
    var companyName: String? = null
        private set

    private var callId: String? = null
    private var lastSeq = -1
    private var skew: Long? = null
    private var ended = false
    private var link: SocketLink? = null
    private var retries = 0
    private var ticker: Job? = null
    private var closer: Job? = null

    override fun now(): Long = clock.millis()

    override fun newMapTracker(): LiveMapTracker = LiveMapTracker.live()

    /** Starts a real call; on success the socket opens and the events follow. */
    suspend fun start(request: StartRequest, companyName: String): StartResult {
        val server = api ?: return StartResult.Offline
        val result = server.startCall(request)
        if (result is StartResult.Started) begin(result.callId, companyName)
        return result
    }

    /** Follows the call [id]: a fresh state, the socket, and `resume` from the start. */
    fun begin(id: String, companyName: String) {
        link?.close()
        closer?.cancel()
        this.companyName = companyName
        callId = id
        lastSeq = -1
        skew = null
        ended = false
        endedByYou = false
        retries = 0
        pathView = LivePathView()
        progress = CallProgress.start(pathView.startView())
        _delivered.clear()
        _listening.value = false
        _liveCallId.value = id
        publish()
        connect()
        startTicker()
    }

    /** A real call joins by ringing the phone: there is nothing to tap here. */
    override fun join(): Boolean = false

    /** Whether the user ended this call themselves (End call), for the past call's outcome. */
    var endedByYou: Boolean = false
        private set

    override fun end() {
        val id = callId ?: return
        if (ended) return
        endedByYou = true
        send(buildJsonObject { put("type", "end"); put("callId", id) })
    }

    /** Listen in, on or off. Receive-only: the microphone is never opened. */
    fun listen(on: Boolean) {
        val id = callId ?: return
        if (ended) return
        _listening.value = on
        send(buildJsonObject { put("type", "listen"); put("callId", id); put("on", on) })
    }

    fun takeOver() {
        val id = callId ?: return
        if (!ended) send(buildJsonObject { put("type", "take_over"); put("callId", id) })
    }

    fun handBack() {
        val id = callId ?: return
        if (!ended) send(buildJsonObject { put("type", "hand_back"); put("callId", id) })
    }

    private fun send(message: JsonObject) {
        link?.send(message.toString())
    }

    private fun connect() {
        val id = callId ?: return
        _connection.value = if (retries == 0) Connection.Connecting else Connection.Reconnecting
        link = connector.connect(object : SocketEvents {
            override fun opened() {
                scope.launch {
                    if (callId != id) return@launch
                    retries = 0
                    _connection.value = Connection.Connected
                    send(buildJsonObject { put("type", "resume"); put("callId", id); put("afterSeq", lastSeq) })
                    if (_listening.value) send(buildJsonObject { put("type", "listen"); put("callId", id); put("on", true) })
                }
            }

            override fun message(text: String) {
                scope.launch { if (callId == id) receive(text) }
            }

            override fun closed() {
                scope.launch {
                    if (callId != id || ended) return@launch
                    link = null
                    _connection.value = Connection.Reconnecting
                    val wait = RETRY_MS[minOf(retries, RETRY_MS.size - 1)]
                    retries += 1
                    delay(wait)
                    if (callId == id && !ended && link == null) connect()
                }
            }
        })
    }

    private fun receive(text: String) {
        val obj = runCatching { json.parseToJsonElement(text).jsonObject }.getOrNull() ?: return
        LiveEvents.listenChunk(obj)?.let { chunk ->
            if (chunk.callId == callId) _audio.tryEmit(chunk)
            return
        }
        val event = LiveEvents.parse(obj) ?: run {
            // An event of a type this app doesn't know yet (a newer server) still takes
            // its place in the order, so the next one isn't seen as a gap and asked for forever.
            if (LiveEvents.unknownTypeAt(obj, callId) == lastSeq + 1) lastSeq += 1
            return
        }
        if (event.callId != callId || event.seq <= lastSeq) return
        if (event.seq > lastSeq + 1) {
            // One or more were missed: ask again from the last one delivered, in order.
            send(buildJsonObject { put("type", "resume"); put("callId", event.callId); put("afterSeq", lastSeq) })
            return
        }
        deliver(event.seq, event.at, event.body)
    }

    private fun deliver(seq: Int, serverAt: Long, body: CallEventBody) {
        val id = callId ?: return
        val localNow = clock.millis()
        val offset = skew ?: (serverAt - localNow).also { skew = it }
        val at = minOf(serverAt - offset, localNow)
        val event = DeliveredEvent(id, seq, at, body, position = null)
        lastSeq = seq
        _delivered += event
        progress = progress.after(event, pathView.after(event))
        if ((body == CallEventBody.UserJoined || body == CallEventBody.UserTookOver) && _listening.value) {
            // The user is on the line themselves: Listen in stops (safety.md), here and on the server.
            _listening.value = false
            send(buildJsonObject { put("type", "listen"); put("callId", id); put("on", false) })
        }
        if (body is CallEventBody.CallEnded) {
            ended = true
            _listening.value = false
            _liveCallId.value = null
            ticker?.cancel()
            // The summary follows call_ended: keep the socket a little, then close it.
            closer = scope.launch {
                delay(SUMMARY_WAIT_MS)
                link?.close()
                link = null
                _connection.value = Connection.Idle
            }
        }
        if (body is CallEventBody.Summary && ended) {
            closer?.cancel()
            link?.close()
            link = null
            _connection.value = Connection.Idle
        }
        publish()
        _events.tryEmit(event)
    }

    private fun publish() {
        val screen = progress.screenAt(clock.millis())
        // A real call's Join_Window opens when the server rings the phone (join_window_opened), after
        // the notice: until then there is no countdown, so the screen can say the person is being told.
        val opened = _delivered.any { it.event is CallEventBody.JoinWindowOpened }
        _state.value = if (opened) screen else screen.copy(joinSecondsLeft = null)
    }

    private fun startTicker() {
        ticker?.cancel()
        val every = tickMs ?: return
        ticker = scope.launch {
            while (isActive && !ended) {
                delay(every)
                publish()
            }
        }
    }

    companion object {
        const val TICK_MS = 250L
        private val RETRY_MS = longArrayOf(500, 1_000, 2_000, 4_000, 8_000)
        private const val SUMMARY_WAIT_MS = 8_000L
    }
}
