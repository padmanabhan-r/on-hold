// What TalkBack reads for each part of the live map: one label per node and
// per option not taken, in tree order (a node, then what sits under it, left
// to right), with how the call stands there. The simulated agent and the
// fictional company are named as such (Requirement 5.8). Pure Kotlin.
package site.hammerlimbo.onhold.map

import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.core.NodeKind
import site.hammerlimbo.onhold.core.OutcomeKind

/** One spoken part of the map, over [box] (dp, the map's own origin). */
data class MapNodeLabel(val id: String, val box: MapRect, val text: String)

object MapNodeLabels {
    fun of(scene: MapScene, status: CallStatus?, simulated: Boolean = true): List<MapNodeLabel> {
        val geometry = scene.geometry
        val edgeTo = geometry.edges.associateBy { it.childId }
        // Under each node: its child nodes and its options not taken, ordered by column.
        val under = HashMap<String, MutableList<Pair<Double, Any>>>()
        for (node in geometry.nodes) {
            val parent = node.node.parentId ?: continue
            under.getOrPut(parent) { mutableListOf() } += node.cell.col to node
        }
        for (stub in geometry.stubs) under.getOrPut(stub.promptId) { mutableListOf() } += stub.cell.col to stub
        val labels = mutableListOf<MapNodeLabel>()
        val visited = HashSet<String>()
        fun visit(node: PlacedNode) {
            if (!visited.add(node.id)) return
            labels += MapNodeLabel(node.id, node.box, nodeText(node, edgeTo[node.id], scene, status, simulated))
            for ((_, item) in under[node.id].orEmpty().sortedBy { it.first }) {
                when (item) {
                    is PlacedNode -> visit(item)
                    is PlacedStub -> labels += MapNodeLabel(item.id, item.box, stubText(item, scene))
                }
            }
        }
        for (root in geometry.nodes.filter { it.node.parentId == null }) visit(root)
        // A node whose parent isn't drawn still gets its label.
        for (node in geometry.nodes) visit(node)
        return labels
    }

    private fun nodeText(placed: PlacedNode, edge: PlacedEdge?, scene: MapScene, status: CallStatus?, simulated: Boolean): String {
        val node = placed.node
        val parts = mutableListOf<String>()
        val prefix = when (val action = edge?.action) {
            is MapViewAction.Key -> "Pressed ${action.keys}: "
            is MapViewAction.Speech -> "Said \u201C${action.phrase}\u201D: "
            MapViewAction.Connect, MapViewAction.Wait, null -> ""
        }
        parts += when (node.kind) {
            NodeKind.Start -> "Call start"
            NodeKind.Prompt -> "$prefix${placed.name}, heard"
            NodeKind.Outcome -> when (node.outcome) {
                OutcomeKind.Person -> if (simulated) "${prefix}Person answered, simulated agent" else "${prefix}Person answered"
                else -> "$prefix${placed.name}"
            }
        }
        if (edge?.superseded == true) parts += "an older route"
        if (node.here) here(node.kind, scene, status, simulated)?.let { parts += it }
        return parts.joinToString(", ")
    }

    /** How the call stands at the node it is at now. */
    private fun here(kind: NodeKind, scene: MapScene, status: CallStatus?, simulated: Boolean): String? = when (status) {
        null, CallStatus.Dialling -> if (kind == NodeKind.Start) "dialling" else "the call is here"
        CallStatus.Connected -> "connected, listening to the menu"
        CallStatus.TakenOver -> "you took over here"
        CallStatus.InMenu -> scene.pendingKey?.let { "pressed $it" } ?: "the call is here"
        CallStatus.OnHold -> "on hold"
        CallStatus.PersonAnswered -> "the call is here"
        CallStatus.Joined -> if (simulated) "joined, simulated" else "joined"
        CallStatus.Missed, CallStatus.Ended, CallStatus.CutOff -> "the call ended here"
    }

    private fun stubText(stub: PlacedStub, scene: MapScene): String =
        if (scene.isChosen(stub)) {
            "Option ${stub.key}: ${stub.fullLabel}, pressed"
        } else {
            "Option ${stub.key}: ${stub.fullLabel}, not taken"
        }
}
