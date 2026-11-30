// One moment of the map, as the drawing code reads it: the geometry, what the
// wire carries, and when each part first appeared, so each part animates in
// once and never again (apps/web/src/components/first-draw.ts). Times are on
// the caller's own clock in ms; the drawing gets "now" on the same clock.
// Pure Kotlin.
package site.hammerlimbo.onhold.map

import site.hammerlimbo.onhold.core.MapViewAction

data class MapScene(
    val geometry: MapGeometry,
    val signal: MapSignal,
    val ring: RingMode,
    /** Keys pressed at the current node, before the next menu is heard. */
    val pendingKey: String?,
    /** When the current Call_Status began, for the dialling rings and the pager ring's flash. */
    val statusSince: Long,
    /** When [pendingKey] was pressed. */
    val keySince: Long?,
    /** When each part first appeared, by [nodeKey], [edgeKey] or a stub's ID. A missing part is settled. */
    val appearedAt: Map<String, Long>,
    /** Every motion shown as its still frame: no arrows, no one-shots, fixed ring patterns. */
    val still: Boolean,
    /** Whether the current node may glow. Off on the start screen's resting map, where nothing glows. */
    val glow: Boolean = true,
) {
    /** The node the call is at now. */
    val here: PlacedNode? get() = geometry.nodes.firstOrNull { it.node.here }

    /** The edge into the node the call is at now, with no key pressed since. */
    fun isLatest(edge: PlacedEdge): Boolean = pendingKey == null && geometry.node(edge.childId)?.node?.here == true

    /** The option whose key was just pressed at the current node, if it is drawn. */
    fun isChosen(stub: PlacedStub): Boolean =
        pendingKey != null && stub.key == pendingKey && geometry.node(stub.promptId)?.node?.here == true

    companion object {
        fun nodeKey(id: String) = "node:$id"
        fun edgeKey(childId: String) = "edge:$childId"

        /** Every part key of [geometry], as [appearedAt] uses them. */
        fun partKeys(geometry: MapGeometry): List<String> =
            geometry.nodes.map { nodeKey(it.id) } + geometry.edges.map { edgeKey(it.childId) } + geometry.stubs.map { it.id }

        /** The keys pressed along the active path, in order: the demo's "2, then 1". */
        fun keysAlongPath(geometry: MapGeometry): List<String> {
            val byParent = geometry.edges.filter { it.active }.associateBy { it.parentId }
            val start = geometry.nodes.firstOrNull { it.node.parentId == null } ?: return emptyList()
            val keys = mutableListOf<String>()
            var at = start.id
            repeat(geometry.edges.size) {
                val edge = byParent[at] ?: return keys
                (edge.action as? MapViewAction.Key)?.let { keys += it.keys }
                at = edge.childId
            }
            return keys
        }
    }
}
