// The Map_View, mirroring MapView, MapViewNode, MapViewEdge and MapViewAction in
// packages/menu-map/src/types.ts. The app never builds one: each is exported
// by scripts/export-android-demo.ts from packages/menu-map and only drawn here.
package site.hammerlimbo.onhold.core

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonClassDiscriminator

@Serializable
enum class NodeKind {
    @SerialName("start") Start,
    @SerialName("prompt") Prompt,
    @SerialName("outcome") Outcome,
}

@Serializable
enum class OutcomeKind {
    @SerialName("queue") Queue,
    @SerialName("person") Person,
    @SerialName("message") Message,
    @SerialName("cut_off") CutOff,
    @SerialName("unknown") Unknown,
}

@Serializable
enum class EdgeStatus {
    @SerialName("current") Current,
    @SerialName("superseded") Superseded,
}

/** What the assistant did on a Branch. The JSON tag is `kind`, as in menu-map. */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
@JsonClassDiscriminator("kind")
sealed interface MapViewAction {
    @Serializable
    @SerialName("connect")
    data object Connect : MapViewAction

    @Serializable
    @SerialName("wait")
    data object Wait : MapViewAction

    @Serializable
    @SerialName("key")
    data class Key(val keys: String) : MapViewAction

    @Serializable
    @SerialName("speech")
    data class Speech(val phrase: String) : MapViewAction
}

@Serializable
data class MapViewNode(
    val id: String,
    val parentId: String?,
    val kind: NodeKind,
    /** Outcome nodes only. */
    val outcome: OutcomeKind?,
    /** Prompt text or message text. */
    val text: String?,
    /** Prompt nodes only. */
    val confidence: Double?,
    val labels: List<String>,
    val depth: Int,
    val active: Boolean,
    /** The node the call is at now. */
    val here: Boolean,
)

@Serializable
data class MapViewEdge(
    val parentId: String,
    val childId: String,
    val action: MapViewAction,
    val firstHeard: Long,
    val lastConfirmed: Long,
    val status: EdgeStatus,
    val active: Boolean,
)

@Serializable
data class MapView(
    val companyId: String,
    val nodes: List<MapViewNode>,
    val edges: List<MapViewEdge>,
)

/** One step of "The path so far": what the assistant did, then what it heard. */
@Serializable
data class PathStep(val action: MapViewAction, val heard: MapViewNode)

/**
 * The active path, from the start node along active edges, as the web's
 * Map_List lists it. Empty before the first menu is heard.
 */
fun MapView.activePath(): List<PathStep> {
    val byId = nodes.associateBy { it.id }
    val activeEdgeFrom = edges.filter { it.active }.associateBy { it.parentId }
    val start = nodes.firstOrNull { it.kind == NodeKind.Start && it.active } ?: return emptyList()
    val steps = mutableListOf<PathStep>()
    var current = start.id
    // Each node has one edge into it, so the walk can't revisit a node; the
    // bound only guards against a malformed asset.
    repeat(edges.size) {
        val edge = activeEdgeFrom[current] ?: return steps
        val child = byId[edge.childId]?.takeIf { it.active } ?: return steps
        steps += PathStep(edge.action, child)
        current = child.id
    }
    return steps
}
