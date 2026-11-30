// The preview control's three glyphs, drawn here in one filled style on a
// 24 dp grid, so no icon library is added.
package site.hammerlimbo.onhold.ui.start

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

private fun glyph(name: String, block: ImageVector.Builder.() -> Unit): ImageVector =
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply(block).build()

internal object PreviewIcons {
    /** Two rounded bars. */
    val Pause: ImageVector by lazy {
        glyph("Pause") {
            path(fill = SolidColor(Color.Black)) {
                moveTo(7f, 5f)
                horizontalLineTo(10f)
                verticalLineTo(19f)
                horizontalLineTo(7f)
                close()
                moveTo(14f, 5f)
                horizontalLineTo(17f)
                verticalLineTo(19f)
                horizontalLineTo(14f)
                close()
            }
        }
    }

    /** A triangle pointing forward. */
    val Play: ImageVector by lazy {
        glyph("Play") {
            path(fill = SolidColor(Color.Black)) {
                moveTo(8f, 5f)
                verticalLineTo(19f)
                lineTo(19f, 12f)
                close()
            }
        }
    }

    /** An open circle with an arrowhead at its top: play again from the start. */
    val Replay: ImageVector by lazy {
        glyph("Replay") {
            path(fill = SolidColor(Color.Black)) {
                // The arrowhead, pointing back (anticlockwise) at the top of the circle.
                moveTo(12.5f, 2.5f)
                lineTo(8.5f, 6f)
                lineTo(12.5f, 9.5f)
                close()
            }
            path(
                fill = null,
                stroke = SolidColor(Color.Black),
                strokeLineWidth = 2.2f,
                strokeLineCap = androidx.compose.ui.graphics.StrokeCap.Round,
            ) {
                // Three quarters of a circle of radius 7 about (12, 13), clockwise from the top round to the left.
                moveTo(12f, 6f)
                arcTo(7f, 7f, 0f, isMoreThanHalf = true, isPositiveArc = true, x1 = 5f, y1 = 13f)
            }
        }
    }
}
