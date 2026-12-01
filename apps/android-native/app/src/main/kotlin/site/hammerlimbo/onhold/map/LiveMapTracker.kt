// The live call's map, derived from the events the replay has delivered: the
// laid-out Map_View after the latest one, the signal and pager ring of the
// Call_Status, the key just pressed, and when each part first appeared. Every
// time is the event's own `at` on the session's clock, so a part animates in
// once, when its event arrived, and never again: not on a tick, not on a
// refit, not when the screen is rebuilt (apps/web/src/components/first-draw.ts).
// Pure Kotlin: the map canvas folds the session's delivered events through it.
package site.hammerlimbo.onhold.map

import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallProgress
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.core.DemoAssets
import site.hammerlimbo.onhold.core.MapView
import site.hammerlimbo.onhold.core.RecordingPosition

/** The live map at one moment: what to draw, and a TalkBack label per part. */
data class LiveMapFrame(
    val scene: MapScene,
    val status: CallStatus?,
    val labels: List<MapNodeLabel>,
    /** When the last event arrived, on the session's clock; null before the first. */
    val lastEventAt: Long?,
) {
    val ended: Boolean get() = status == CallStatus.Ended || status == CallStatus.Missed || status == CallStatus.CutOff
}

/**
 * Folds a call's delivered events, in order, into a [LiveMapFrame]. Give it
 * the whole list each time: it reads only the events it hasn't seen, and a
 * new call ID starts it afresh. A drawn node keeps its cell for the whole
 * call (MapLayout.place), so the map grows without moving anything.
 */
class LiveMapTracker(
    private val startView: MapView,
    private val views: MapViewSource,
    /** The sample's agent and join are simulated; a real call's aren't. */
    private val simulated: Boolean = true,
) {
    /** A tracker over a Recording: each event's view is the exported one at its position. */
    constructor(startView: MapView, viewAt: (RecordingPosition) -> MapView) : this(
        startView,
        object : MapViewSource {
            override fun reset() = Unit

            override fun after(event: DeliveredEvent): MapView? = event.position?.let(viewAt)
        },
    )

    private var callId: String? = null
    private var seen = 0
    private var view = startView
    private var geometry = MapLayout.layout(startView)
    private val appearedAt = HashMap<String, Long>()
    private var status: CallStatus? = null
    private var statusSince = 0L
    private var pendingKey: String? = null
    private var keySince: Long? = null
    private var lastEventAt: Long? = null
    private var frame: LiveMapFrame? = null

    fun update(events: List<DeliveredEvent>): LiveMapFrame {
        val id = events.firstOrNull()?.callId
        if (id != callId || events.size < seen) reset(id)
        if (seen == events.size) frame?.let { return it }
        for (index in seen until events.size) fold(events[index])
        seen = events.size
        return build().also { frame = it }
    }

    private fun reset(id: String?) {
        views.reset()
        callId = id
        seen = 0
        view = startView
        geometry = MapLayout.layout(startView)
        appearedAt.clear()
        status = null
        statusSince = 0L
        pendingKey = null
        keySince = null
        lastEventAt = null
        frame = null
    }

    private fun fold(event: DeliveredEvent) {
        val body = event.event
        val at = event.at
        // The start view's parts appear with the first event: Call start lights in.
        if (lastEventAt == null) for (key in MapScene.partKeys(geometry)) appearedAt.putIfAbsent(key, at)
        lastEventAt = at
        val next = CallProgress.statusAfter(body, status)
        if (next != status) {
            status = next
            statusSince = at
        }
        // The keys pressed since the last thing heard, as MapSignals.pendingKey.
        when (body) {
            is CallEventBody.KeyPressed -> {
                pendingKey = body.keys
                keySince = at
            }
            is CallEventBody.MenuHeard, CallEventBody.OnHold, is CallEventBody.PersonDetected, is CallEventBody.CallEnded -> {
                pendingKey = null
                keySince = null
            }
            else -> Unit
        }
        // End's own call_ended has no position and leaves the map as it was.
        val nextView = views.after(event) ?: view
        if (nextView != view) {
            view = nextView
            geometry = MapLayout.layout(nextView, geometry.cells)
            for (key in MapScene.partKeys(geometry)) appearedAt.putIfAbsent(key, at)
        }
    }

    private fun build(): LiveMapFrame {
        val scene = MapScene(
            geometry = geometry,
            signal = MapSignals.signalFor(status),
            ring = MapSignals.ringFor(status),
            pendingKey = pendingKey,
            statusSince = statusSince,
            keySince = keySince,
            appearedAt = HashMap(appearedAt),
            still = false,
        )
        return LiveMapFrame(scene, status, MapNodeLabels.of(scene, status, simulated), lastEventAt)
    }

    companion object {
        /** A tracker over the bundled demo assets. */
        fun of(assets: DemoAssets): LiveMapTracker =
            LiveMapTracker(assets.mapViews.main.first()) { assets.viewAt(it.branch, it.index) }

        /** A tracker over a real call: its own path, built from its events. */
        fun live(): LiveMapTracker {
            val path = LivePathView()
            return LiveMapTracker(path.startView(), path, simulated = false)
        }
    }
}
