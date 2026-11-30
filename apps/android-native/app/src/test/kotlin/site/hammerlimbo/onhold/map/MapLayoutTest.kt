package site.hammerlimbo.onhold.map

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import site.hammerlimbo.onhold.core.EdgeStatus
import site.hammerlimbo.onhold.core.MapView
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.core.MapViewEdge
import site.hammerlimbo.onhold.core.MapViewNode
import site.hammerlimbo.onhold.core.NodeKind
import site.hammerlimbo.onhold.core.OutcomeKind
import site.hammerlimbo.onhold.core.loadBundledAssets

class MapLayoutTest {
    private val assets = loadBundledAssets()
    private val main = assets.mapViews.main
    private val allViews = main + assets.mapViews.joined + assets.mapViews.missed

    /** Lays out [views] in order, each keeping the cells of the one before, as a growing map does. */
    private fun grow(views: List<MapView>): List<MapGeometry> {
        var cells = emptyMap<String, Cell>()
        return views.map { view -> MapLayout.layout(view, cells).also { cells = it.cells } }
    }

    @Test
    fun eachNodesRowIsItsDepth() {
        for (geometry in grow(main) + allViews.map { MapLayout.layout(it) }) {
            for (node in geometry.nodes) assertEquals(node.node.depth, node.cell.row)
        }
    }

    @Test
    fun optionsAreCentredUnderTheirPrompt() {
        // Main entry 4: the main menu heard and 2 pressed, nothing taken yet.
        val menu = MapLayout.layout(main[4])
        val prompt = menu.nodes.single { it.node.kind == NodeKind.Prompt }
        val row = menu.stubs.filter { it.promptId == prompt.id }
        assertEquals(listOf("1", "2", "3"), row.map { it.key })
        assertEquals(listOf(-1.0, 0.0, 1.0), row.map { it.cell.col - prompt.cell.col })
        assertTrue(row.all { it.cell.row == prompt.cell.row + 1 })
        // The middle option's centre sits under the prompt's centre.
        assertEquals(prompt.box.centerX, row[1].box.centerX, 0.001f)

        // On hold: billing took key 2's slot, the queue key 1's slot under billing.
        val hold = MapLayout.layout(main[9])
        val byName = hold.nodes.associateBy { it.name }
        assertEquals(Cell(1, 0.0), byName.getValue("Main menu").cell)
        assertEquals(Cell(2, 0.0), byName.getValue("Billing and refunds").cell)
        assertEquals(Cell(3, -1.0), byName.getValue("Refund queue").cell)
        val billingId = byName.getValue("Billing and refunds").id
        assertEquals(listOf(0.0, 1.0), hold.stubs.filter { it.promptId == billingId }.map { it.cell.col })
    }

    @Test
    fun anEvenNumberOfOptionsSitsOnHalfSteps() {
        val view = view(
            node("s", null, NodeKind.Start, depth = 0),
            node("m", "s", NodeKind.Prompt, depth = 1, text = "For sales, press 1. For support, press 2."),
            edges = listOf(edge("s", "m", MapViewAction.Connect)),
        )
        val geometry = MapLayout.layout(view)
        assertEquals(listOf(-0.5, 0.5), geometry.stubs.map { it.cell.col })
    }

    @Test
    fun noTwoNodesOrOptionsOverlap() {
        for (geometry in grow(main) + allViews.map { MapLayout.layout(it) }) {
            assertTrue(MapLayout.hasNoOverlap(geometry))
        }
        // Two neighbouring menus whose options want the same cells: they move aside.
        val crowded = view(
            node("s", null, NodeKind.Start, depth = 0),
            node("m", "s", NodeKind.Prompt, depth = 1, text = "For sales, press 1. For support, press 2."),
            node("a", "m", NodeKind.Prompt, depth = 2, text = "For a, press 1. For b, press 2. For c, press 3."),
            node("b", "m", NodeKind.Prompt, depth = 2, text = "For d, press 1. For e, press 2. For f, press 3."),
            edges = listOf(
                edge("s", "m", MapViewAction.Connect),
                edge("m", "a", MapViewAction.Key("1")),
                edge("m", "b", MapViewAction.Key("2")),
            ),
        )
        val geometry = MapLayout.layout(crowded)
        assertEquals(6, geometry.stubs.size)
        assertTrue(MapLayout.hasNoOverlap(geometry))
        val cells = geometry.nodes.map { it.cell } + geometry.stubs.map { it.cell }
        assertEquals(cells.size, cells.toSet().size)
    }

    @Test
    fun aDrawnNodeNeverMovesAsTheMapGrows() {
        val grown = grow(main)
        for (i in 1 until grown.size) {
            val before = grown[i - 1].cells
            for ((id, cell) in grown[i].cells) {
                before[id]?.let { assertEquals("node $id at step $i", it, cell) }
            }
        }
        // The queue turning into a person takes the queue's cell.
        val queue = grown[9].nodes.single { it.node.outcome == OutcomeKind.Queue }
        val person = grown[13].nodes.single { it.node.outcome == OutcomeKind.Person }
        assertEquals(queue.cell, person.cell)
        assertEquals(queue.box, person.box)
    }

    @Test
    fun theLayoutIsDeterministic() {
        for (view in allViews) assertEquals(MapLayout.layout(view), MapLayout.layout(view))
        assertEquals(grow(main), grow(main))
    }

    @Test
    fun linesRunFromEachOptionsOwnPointIntoTheNextNodesTop() {
        val hold = MapLayout.layout(main[9])
        val byId = hold.nodes.associateBy { it.id }
        for (edge in hold.edges) {
            val child = byId.getValue(edge.childId).box
            assertEquals(MapPoint(child.centerX, child.top), edge.line.to)
            assertEquals(byId.getValue(edge.parentId).box.bottom, edge.line.from.y, 0.001f)
        }
        // Key 1 of billing's three options leaves from a quarter of its width.
        val billing = hold.nodes.single { it.name == "Billing and refunds" }
        val toQueue = hold.edges.single { it.parentId == billing.id }
        assertEquals(billing.box.left + billing.box.width / 4, toQueue.line.from.x, 0.001f)
        // The bounds take in every node and option, with room for the pager ring.
        for (box in hold.nodes.map { it.box } + hold.stubs.map { it.box }) {
            assertTrue(box.left >= hold.bounds.left && box.right <= hold.bounds.right)
            assertTrue(box.top >= hold.bounds.top && box.bottom <= hold.bounds.bottom)
        }
    }

    @Test
    fun pagerRingLightsSitOnTheRingAndStartPastTheTopMiddle() {
        val points = PagerRing.perimeterPoints(120f, 76f, 20f, PagerRing.DOTS)
        assertEquals(PagerRing.DOTS, points.size)
        for (p in points) {
            assertTrue(p.x in -0.01f..120.01f && p.y in -0.01f..76.01f)
            val onEdge = p.x < 0.01f || p.x > 119.99f || p.y < 0.01f || p.y > 75.99f
            val inCorner = (p.x < 20f || p.x > 100f) && (p.y < 20f || p.y > 56f)
            assertTrue("$p", onEdge || inCorner)
        }
        assertEquals(0f, points.first().y, 0.001f)
        assertTrue(points.first().x > 60f)
    }

    private fun node(
        id: String,
        parentId: String?,
        kind: NodeKind,
        depth: Int,
        text: String? = null,
    ) = MapViewNode(
        id = id,
        parentId = parentId,
        kind = kind,
        outcome = null,
        text = text,
        confidence = if (kind == NodeKind.Prompt) 0.9 else null,
        labels = emptyList(),
        depth = depth,
        active = false,
        here = false,
    )

    private fun edge(parentId: String, childId: String, action: MapViewAction) =
        MapViewEdge(parentId, childId, action, firstHeard = 0, lastConfirmed = 0, status = EdgeStatus.Current, active = false)

    private fun view(vararg nodes: MapViewNode, edges: List<MapViewEdge>) = MapView("test", nodes.toList(), edges)
}
