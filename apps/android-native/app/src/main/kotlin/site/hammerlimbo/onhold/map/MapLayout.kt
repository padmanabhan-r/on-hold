// Where each part of the menu map sits: the same fixed grid as
// apps/web/src/map/grid-layout.ts and stubs.ts, in dp. A node's row is its
// depth. A prompt's options, taken or not, form one row under it in the
// menu's own order, centred under it. A node's cell is chosen once, when it
// first appears, and kept while it stays in the view, so a drawn node never
// moves as the map grows. Pure Kotlin with no Compose types: the map canvas
// and the start screen's preview both draw from this.
package site.hammerlimbo.onhold.map

import site.hammerlimbo.onhold.core.EdgeStatus
import site.hammerlimbo.onhold.core.MapView
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.core.MapViewNode
import site.hammerlimbo.onhold.core.NodeKind
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** A grid cell. [col] is a half step when a menu has an even number of options. */
data class Cell(val row: Int, val col: Double)

data class MapPoint(val x: Float, val y: Float)

/** A box in dp, from the map's own origin. */
data class MapRect(val left: Float, val top: Float, val width: Float, val height: Float) {
    val right: Float get() = left + width
    val bottom: Float get() = top + height
    val centerX: Float get() = left + width / 2

    /** True when the two boxes share any area; touching edges don't count. */
    fun overlaps(other: MapRect): Boolean =
        left < other.right && other.left < right && top < other.bottom && other.top < bottom

    fun inflate(by: Float) = MapRect(left - by, top - by, width + 2 * by, height + 2 * by)

    fun union(other: MapRect): MapRect {
        val l = min(left, other.left)
        val t = min(top, other.top)
        return MapRect(l, t, max(right, other.right) - l, max(bottom, other.bottom) - t)
    }
}

/** A Map_View node in its cell, with its short name and one source point per option. */
data class PlacedNode(
    val node: MapViewNode,
    val cell: Cell,
    val name: String,
    val box: MapRect,
    val sources: Int,
) {
    val id: String get() = node.id
}

/**
 * A line between two points, drawn as a smooth step: down from [from] to
 * [midY], across, then down into [to]. [label] is where its key badge sits.
 */
data class StepLine(val from: MapPoint, val to: MapPoint) {
    val midY: Float get() = (from.y + to.y) / 2
    val label: MapPoint get() = MapPoint((from.x + to.x) / 2, midY)

    /** The corners of the step, start and end included. */
    val points: List<MapPoint>
        get() = if (from.x == to.x) {
            listOf(from, to)
        } else {
            listOf(from, MapPoint(from.x, midY), MapPoint(to.x, midY), to)
        }
}

/** A Map_View edge. Its ID is its child's, as on the web. */
data class PlacedEdge(
    val parentId: String,
    val childId: String,
    val action: MapViewAction,
    val active: Boolean,
    val superseded: Boolean,
    val line: StepLine,
) {
    val id: String get() = childId
}

/**
 * An option a prompt offered that the call did not take: drawing only, never
 * part of the Map_View. [index] is its place in the menu, for the fan-in.
 */
data class PlacedStub(
    val id: String,
    val promptId: String,
    val key: String,
    val label: String,
    val fullLabel: String,
    val index: Int,
    val cell: Cell,
    val box: MapRect,
    val line: StepLine,
)

data class MapGeometry(
    val cells: Map<String, Cell>,
    val nodes: List<PlacedNode>,
    val edges: List<PlacedEdge>,
    val stubs: List<PlacedStub>,
    /** Every node and option, with room around them for the pager ring. */
    val bounds: MapRect,
) {
    fun node(id: String): PlacedNode? = nodes.firstOrNull { it.id == id }
}

object MapLayout {
    /** One grid cell, and the largest node drawn in it, as on the web. */
    const val CELL_WIDTH = 108f
    const val CELL_HEIGHT = 84f
    const val NODE_WIDTH = 100f
    const val NODE_HEIGHT = 56f
    const val STUB_HEIGHT = 40f

    /** How far the pager ring reaches outside a node. */
    const val RING_MARGIN = 10f

    /** A stub's ID never clashes with a Node_Id, which is 32 hex characters. */
    const val STUB_PREFIX = "stub:"

    fun nodeWidth(kind: NodeKind): Float = when (kind) {
        NodeKind.Start -> 96f
        NodeKind.Prompt -> NODE_WIDTH
        NodeKind.Outcome -> 68f
    }

    fun nodeHeight(kind: NodeKind): Float = when (kind) {
        NodeKind.Start -> 32f
        NodeKind.Prompt -> NODE_HEIGHT
        NodeKind.Outcome -> 68f
    }

    /**
     * The node's box, centred in its cell. A node taller than the prompt row
     * (the outcome disc) hangs from the cell's top edge.
     */
    fun nodeBox(cell: Cell, kind: NodeKind): MapRect {
        val width = nodeWidth(kind)
        val height = nodeHeight(kind)
        return MapRect(
            left = cell.col.toFloat() * CELL_WIDTH + (NODE_WIDTH - width) / 2,
            top = cell.row * CELL_HEIGHT + max(0f, (NODE_HEIGHT - height) / 2),
            width = width,
            height = height,
        )
    }

    fun stubBox(cell: Cell): MapRect = MapRect(
        left = cell.col.toFloat() * CELL_WIDTH,
        top = cell.row * CELL_HEIGHT + (NODE_HEIGHT - STUB_HEIGHT) / 2,
        width = NODE_WIDTH,
        height = STUB_HEIGHT,
    )

    /** Where option [index] of [count] sits, in columns from its menu's own. */
    fun slotOffset(index: Int, count: Int): Double = index - (count - 1) / 2.0

    /** The column offset of the option [text] gives to [key], or null when it names none. */
    fun optionOffset(text: String?, key: String): Double? {
        if (text == null) return null
        val options = MenuOptions.parse(text)
        val index = options.indexOfFirst { it.key == key }
        return if (index < 0) null else slotOffset(index, options.size)
    }

    /** The nearest free column to [col] in [row], trying outward in [dir] first. */
    fun freeCol(taken: Set<Cell>, row: Int, col: Double, dir: Int): Double {
        var step = 0
        while (true) {
            for (next in doubleArrayOf(col + dir * step, col - dir * step)) {
                if (Cell(row, next) !in taken) return next
            }
            step += 1
        }
    }

    /**
     * The cells of [view]'s nodes. Every node still in the view keeps its
     * cell in [previous]. Each new node, in view order (parents first), gets
     * row = depth and the slot of its key among its parent's options;
     * without a slot, col = max(parent's column, one past the last column
     * used in that row). A taken cell moves a new node to the nearest free
     * one. A node that left the view gives up its cell, so a queue turning
     * into a person takes the same one.
     */
    fun place(view: MapView, previous: Map<String, Cell> = emptyMap()): Map<String, Cell> {
        val placed = LinkedHashMap<String, Cell>()
        for (node in view.nodes) previous[node.id]?.let { placed[node.id] = it }
        val taken = placed.values.toMutableSet()
        val lastColInRow = HashMap<Int, Double>()
        for (cell in placed.values) lastColInRow[cell.row] = max(lastColInRow[cell.row] ?: Double.NEGATIVE_INFINITY, cell.col)
        val byId = view.nodes.associateBy { it.id }
        val edgeTo = view.edges.associateBy { it.childId }
        for (node in view.nodes) {
            if (node.id in placed) continue
            val parentCell = node.parentId?.let { placed[it] }
            val action = edgeTo[node.id]?.action
            val offset = if (parentCell != null && action is MapViewAction.Key) {
                optionOffset(node.parentId?.let { byId[it] }?.text, action.keys)
            } else {
                null
            }
            val row = node.depth
            val col = if (parentCell != null && offset != null) {
                freeCol(taken, row, parentCell.col + offset, if (offset < 0) -1 else 1)
            } else {
                max(parentCell?.col ?: 0.0, (lastColInRow[row] ?: Double.NEGATIVE_INFINITY) + 1)
            }
            val cell = Cell(row, col)
            placed[node.id] = cell
            taken += cell
            lastColInRow[row] = max(lastColInRow[row] ?: Double.NEGATIVE_INFINITY, col)
        }
        return placed
    }

    /** Where source point [index] of [count] sits along a node's bottom edge. */
    private fun sourcePoint(box: MapRect, index: Int, count: Int): MapPoint {
        val n = max(1, count)
        return MapPoint(box.left + box.width * (index + 1) / (n + 1), box.bottom)
    }

    /** The source point for an option, or the middle one for anything else. */
    private fun sourceIndex(count: Int, optionIndex: Int?): Int {
        val n = max(1, count)
        return if (optionIndex != null && optionIndex in 0 until n) optionIndex else floor((n - 1) / 2.0).toInt()
    }

    private fun targetPoint(box: MapRect) = MapPoint(box.centerX, box.top)

    /** The whole map for [view], keeping the cells of [previous] (see [place]). */
    fun layout(view: MapView, previous: Map<String, Cell> = emptyMap()): MapGeometry {
        val cells = place(view, previous)
        val names = NodeNames.of(view)
        val options = view.nodes.associate { node ->
            node.id to if (node.kind == NodeKind.Prompt && node.text != null) MenuOptions.parse(node.text) else emptyList()
        }
        val nodes = view.nodes.map { node ->
            val cell = cells.getValue(node.id)
            PlacedNode(
                node = node,
                cell = cell,
                name = names[node.id].orEmpty(),
                box = nodeBox(cell, node.kind),
                sources = max(1, options[node.id]?.size ?: 0),
            )
        }
        val placedById = nodes.associateBy { it.id }
        val edges = view.edges.mapNotNull { edge ->
            val parent = placedById[edge.parentId] ?: return@mapNotNull null
            val child = placedById[edge.childId] ?: return@mapNotNull null
            val action = edge.action
            val optionIndex = if (action is MapViewAction.Key) {
                options[edge.parentId].orEmpty().indexOfFirst { it.key == action.keys }
            } else {
                null
            }
            PlacedEdge(
                parentId = edge.parentId,
                childId = edge.childId,
                action = action,
                active = edge.active,
                superseded = edge.status == EdgeStatus.Superseded,
                line = StepLine(
                    sourcePoint(parent.box, sourceIndex(parent.sources, optionIndex), parent.sources),
                    targetPoint(child.box),
                ),
            )
        }
        val stubs = stubsFor(view, cells, nodes, options)
        var bounds: MapRect? = null
        for (box in nodes.map { it.box } + stubs.map { it.box }) bounds = bounds?.union(box) ?: box
        return MapGeometry(
            cells = cells,
            nodes = nodes,
            edges = edges,
            stubs = stubs,
            bounds = (bounds ?: MapRect(0f, 0f, 1f, 1f)).inflate(RING_MARGIN),
        )
    }

    /**
     * Each option not taken sits in its own key's slot in the row under its
     * prompt, where a node later taking that key will land. A cell a node or
     * another option holds moves it to the nearest free one; options are
     * drawing only, so they may move as the map grows, nodes never do.
     */
    private fun stubsFor(
        view: MapView,
        cells: Map<String, Cell>,
        nodes: List<PlacedNode>,
        options: Map<String, List<MenuOption>>,
    ): List<PlacedStub> {
        val used = cells.values.toMutableSet()
        val stubs = mutableListOf<PlacedStub>()
        for (prompt in nodes) {
            if (prompt.node.kind != NodeKind.Prompt || prompt.node.text == null) continue
            val taken = view.edges
                .filter { it.parentId == prompt.id }
                .mapNotNull { (it.action as? MapViewAction.Key)?.keys }
                .toSet()
            val row = prompt.cell.row + 1
            val menu = options[prompt.id].orEmpty()
            for ((index, option) in menu.withIndex()) {
                if (option.key in taken) continue
                val offset = slotOffset(index, menu.size)
                val col = freeCol(used, row, prompt.cell.col + offset, if (offset < 0) -1 else 1)
                val cell = Cell(row, col)
                used += cell
                val box = stubBox(cell)
                stubs += PlacedStub(
                    id = "$STUB_PREFIX${prompt.id}:${option.key}",
                    promptId = prompt.id,
                    key = option.key,
                    label = NodeNames.shortLabel(option.label),
                    fullLabel = option.label,
                    index = index,
                    cell = cell,
                    box = box,
                    line = StepLine(sourcePoint(prompt.box, index, menu.size), targetPoint(box)),
                )
            }
        }
        return stubs
    }

    /** True when no two drawn boxes (nodes and options) share any area. */
    fun hasNoOverlap(geometry: MapGeometry): Boolean {
        val boxes = geometry.nodes.map { it.box } + geometry.stubs.map { it.box }
        for (i in boxes.indices) for (j in i + 1 until boxes.size) if (boxes[i].overlaps(boxes[j])) return false
        return true
    }

    /** The rough length of a step line, for arrow counts and speeds. */
    fun approxLength(line: StepLine): Float = abs(line.to.x - line.from.x) + abs(line.to.y - line.from.y)
}
