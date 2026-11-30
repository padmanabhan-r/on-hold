package site.hammerlimbo.onhold.ui.theme

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

/** The bench grid's cell, as on the web (40 px there, 40 dp here). */
val BenchGridCell: Dp = 40.dp

/**
 * The bench: the canvas colour ruled with a faint 1 dp grid every [cell].
 * The web offsets its grid by one pixel (`background-position: -1px -1px`),
 * so the lines sit at the cell's last pixel; this does the same.
 */
fun Modifier.benchGrid(
    cell: Dp = BenchGridCell,
    background: Color = OnHoldColors.Canvas,
    line: Color = OnHoldColors.Grid,
): Modifier = drawBehind {
    drawRect(background)
    val step = cell.toPx()
    val stroke = 1.dp.toPx()
    var x = step - stroke
    while (x < size.width) {
        drawRect(line, topLeft = Offset(x, 0f), size = Size(stroke, size.height))
        x += step
    }
    var y = step - stroke
    while (y < size.height) {
        drawRect(line, topLeft = Offset(0f, y), size = Size(size.width, stroke))
        y += step
    }
}

/** Which edge of a composable a seam runs along. */
enum class SeamEdge { Top, Bottom, Start, End }

/** The seam tile: 22 dp along the seam, 14 dp across it. */
private val SeamTileLength = 22.dp
private val SeamTileDepth = 14.dp

/** The dashes inside one tile (4 on, 3 off from the tile's start), in dp. */
private val SeamDashes = listOf(0f to 4f, 7f to 11f, 14f to 18f, 21f to 22f)

/**
 * A stitched seam along one [edge]: a dashed line crossed by one short
 * diagonal suture every 22 dp, the web's `--seam` and `--seam-v` tiles drawn
 * in Compose. The band is 14 dp deep, inside the composable's bounds, so give
 * the edge at least that much padding. For a free-standing divider, put it on
 * a 14 dp tall (or wide) box.
 */
fun Modifier.stitchedSeam(
    edge: SeamEdge = SeamEdge.Top,
    dash: Color = OnHoldColors.Line,
    suture: Color = OnHoldColors.Stitch,
): Modifier = drawBehind {
    when (edge) {
        SeamEdge.Top -> drawHorizontalSeam(top = 0f, dash = dash, suture = suture)
        SeamEdge.Bottom -> drawHorizontalSeam(top = size.height - SeamTileDepth.toPx(), dash = dash, suture = suture)
        SeamEdge.Start -> drawVerticalSeam(left = if (isRtl) size.width - SeamTileDepth.toPx() else 0f, dash, suture)
        SeamEdge.End -> drawVerticalSeam(left = if (isRtl) 0f else size.width - SeamTileDepth.toPx(), dash, suture)
    }
}

private val DrawScope.isRtl: Boolean
    get() = layoutDirection == LayoutDirection.Rtl

/** Tile: `M0 7h22` dashed 4/3 at 1.5, suture `M8 2.5l6 9` at 2 with round caps. */
private fun DrawScope.drawHorizontalSeam(top: Float, dash: Color, suture: Color) {
    val unit = 1.dp.toPx()
    val tile = SeamTileLength.toPx()
    val midY = top + 7 * unit
    var x = 0f
    while (x < size.width) {
        for ((from, to) in SeamDashes) {
            val start = x + from * unit
            if (start >= size.width) break
            val end = minOf(x + to * unit, size.width)
            drawLine(dash, Offset(start, midY), Offset(end, midY), strokeWidth = 1.5f * unit)
        }
        // A suture that would cross the edge is left out, so the seam ends inside its bounds.
        if (x + 15 * unit <= size.width) {
            drawLine(
                suture,
                Offset(x + 8 * unit, top + 2.5f * unit),
                Offset(x + 14 * unit, top + 11.5f * unit),
                strokeWidth = 2 * unit,
                cap = StrokeCap.Round,
            )
        }
        x += tile
    }
}

/** Tile: `M7 0v22` dashed 4/3 at 1.5, suture `M2.5 8l9 6` at 2 with round caps. */
private fun DrawScope.drawVerticalSeam(left: Float, dash: Color, suture: Color) {
    val unit = 1.dp.toPx()
    val tile = SeamTileLength.toPx()
    val midX = left + 7 * unit
    var y = 0f
    while (y < size.height) {
        for ((from, to) in SeamDashes) {
            val start = y + from * unit
            if (start >= size.height) break
            val end = minOf(y + to * unit, size.height)
            drawLine(dash, Offset(midX, start), Offset(midX, end), strokeWidth = 1.5f * unit)
        }
        if (y + 15 * unit <= size.height) {
            drawLine(
                suture,
                Offset(left + 2.5f * unit, y + 8 * unit),
                Offset(left + 11.5f * unit, y + 14 * unit),
                strokeWidth = 2 * unit,
                cap = StrokeCap.Round,
            )
        }
        y += tile
    }
}
