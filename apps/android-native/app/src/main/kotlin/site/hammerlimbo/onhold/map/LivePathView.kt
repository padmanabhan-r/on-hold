// The live map of a real call: a Map_View of this call's own path, built from
// its events in order (Call start, each menu or the Voice assistant step, the
// key or the words between them, a wait into the queue, the person), so the
// canvas and its motion draw a real call as they draw the sample. A real call
// draws only its own path, as the web's live screen puts this call first.
package site.hammerlimbo.onhold.map

import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.DeliveredEvent
import site.hammerlimbo.onhold.core.EdgeStatus
import site.hammerlimbo.onhold.core.MapView
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.core.MapViewEdge
import site.hammerlimbo.onhold.core.MapViewNode
import site.hammerlimbo.onhold.core.NodeKind
import site.hammerlimbo.onhold.core.OutcomeKind

/** Where the tracker gets the Map_View after each event. */
interface MapViewSource {
    /** A new call: forget the last one. */
    fun reset()

    /** The view after [event], or null to keep the current one. */
    fun after(event: DeliveredEvent): MapView?
}

/** Builds a real call's path view from its events. */
class LivePathView(private val companyId: String = "live") : MapViewSource {
    private val nodes = mutableListOf<MapViewNode>()
    private val edges = mutableListOf<MapViewEdge>()
    private var pending: MapViewAction? = null

    init {
        reset()
    }

    /** The view before the first event: Call start alone. */
    fun startView(): MapView = MapView(companyId, listOf(startNode(here = true)), emptyList())

    override fun reset() {
        nodes.clear()
        edges.clear()
        nodes += startNode(here = true)
        pending = null
    }

    override fun after(event: DeliveredEvent): MapView? = when (val body = event.event) {
        is CallEventBody.MenuHeard -> {
            val last = nodes.last()
            if (last.kind == NodeKind.Prompt && last.text == body.text) {
                null
            } else {
                add(NodeKind.Prompt, null, body.text, body.confidence, event.at)
            }
        }
        is CallEventBody.KeyPressed -> {
            pending = MapViewAction.Key(body.keys)
            null
        }
        is CallEventBody.SpeechSaid -> {
            if (nodes.last().kind == NodeKind.Prompt) pending = MapViewAction.Speech(body.text)
            null
        }
        CallEventBody.OnHold -> {
            val last = nodes.last()
            if (last.kind == NodeKind.Outcome && last.outcome == OutcomeKind.Queue) null else add(NodeKind.Outcome, OutcomeKind.Queue, null, null, event.at)
        }
        is CallEventBody.PersonDetected -> {
            val last = nodes.last()
            if (last.kind == NodeKind.Outcome && last.outcome == OutcomeKind.Person) null else add(NodeKind.Outcome, OutcomeKind.Person, null, null, event.at)
        }
        else -> null
    }

    private fun add(kind: NodeKind, outcome: OutcomeKind?, text: String?, confidence: Double?, at: Long): MapView {
        val parent = nodes.last()
        val action = pending ?: if (parent.kind == NodeKind.Start) MapViewAction.Connect else MapViewAction.Wait
        pending = null
        val id = "n${nodes.size}"
        nodes[nodes.lastIndex] = parent.copy(here = false)
        nodes += MapViewNode(
            id = id,
            parentId = parent.id,
            kind = kind,
            outcome = outcome,
            text = text,
            confidence = confidence,
            labels = emptyList(),
            depth = parent.depth + 1,
            active = true,
            here = true,
        )
        edges += MapViewEdge(parent.id, id, action, at, at, EdgeStatus.Current, active = true)
        return MapView(companyId, nodes.toList(), edges.toList())
    }

    private fun startNode(here: Boolean) = MapViewNode(
        id = "start",
        parentId = null,
        kind = NodeKind.Start,
        outcome = null,
        text = null,
        confidence = null,
        labels = emptyList(),
        depth = 0,
        active = true,
        here = here,
    )
}
