// The app's own line icons, drawn on a 24 dp grid in one stroke weight, so no
// icon library is added: the three destinations and the demo card's arrow.
package site.hammerlimbo.onhold.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathBuilder
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

private fun lineIcon(name: String, stroke: Float = 1.8f, block: PathBuilder.() -> Unit): ImageVector =
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
        path(
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = stroke,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
            pathBuilder = block,
        )
    }.build()

object AppIcons {
    /** A handset: the Call destination. */
    val Handset: ImageVector by lazy {
        lineIcon("Handset") {
            moveTo(6.5f, 3.5f)
            horizontalLineTo(9.2f)
            lineTo(10.5f, 7.5f)
            lineTo(8.6f, 9.1f)
            curveTo(9.7f, 11.6f, 12.4f, 14.3f, 14.9f, 15.4f)
            lineTo(16.5f, 13.5f)
            lineTo(20.5f, 14.8f)
            verticalLineTo(17.5f)
            curveTo(20.5f, 18.6f, 19.6f, 19.5f, 18.5f, 19.5f)
            curveTo(10.8f, 19.0f, 5.0f, 13.2f, 4.5f, 5.5f)
            curveTo(4.5f, 4.4f, 5.4f, 3.5f, 6.5f, 3.5f)
            close()
        }
    }

    /** Two map cards, one behind the other, with a wire on the front one: Saved. */
    val MapCards: ImageVector by lazy {
        lineIcon("MapCards") {
            // The front card.
            moveTo(6f, 8.5f)
            horizontalLineTo(14.5f)
            arcToRelative(1.8f, 1.8f, 0f, isMoreThanHalf = false, isPositiveArc = true, dx1 = 1.8f, dy1 = 1.8f)
            verticalLineTo(18.2f)
            arcToRelative(1.8f, 1.8f, 0f, isMoreThanHalf = false, isPositiveArc = true, dx1 = -1.8f, dy1 = 1.8f)
            horizontalLineTo(6f)
            arcToRelative(1.8f, 1.8f, 0f, isMoreThanHalf = false, isPositiveArc = true, dx1 = -1.8f, dy1 = -1.8f)
            verticalLineTo(10.3f)
            arcToRelative(1.8f, 1.8f, 0f, isMoreThanHalf = false, isPositiveArc = true, dx1 = 1.8f, dy1 = -1.8f)
            close()
            // The card behind it: only its top and end edges show.
            moveTo(8.2f, 5.8f)
            arcToRelative(1.8f, 1.8f, 0f, isMoreThanHalf = false, isPositiveArc = true, dx1 = 1.8f, dy1 = -1.8f)
            horizontalLineTo(18f)
            arcToRelative(1.8f, 1.8f, 0f, isMoreThanHalf = false, isPositiveArc = true, dx1 = 1.8f, dy1 = 1.8f)
            verticalLineTo(13.7f)
            arcToRelative(1.8f, 1.8f, 0f, isMoreThanHalf = false, isPositiveArc = true, dx1 = -1.8f, dy1 = 1.8f)
            // The wire on the front card.
            moveTo(7.3f, 15.5f)
            horizontalLineTo(10.2f)
            lineTo(11.6f, 13f)
        }
    }

    /** A price tag: Plans. */
    val PriceTag: ImageVector by lazy {
        lineIcon("PriceTag") {
            moveTo(3.8f, 4.8f)
            verticalLineTo(10.6f)
            lineTo(13.1f, 19.9f)
            arcToRelative(1.5f, 1.5f, 0f, isMoreThanHalf = false, isPositiveArc = false, dx1 = 2.1f, dy1 = 0f)
            lineTo(20.2f, 14.9f)
            arcToRelative(1.5f, 1.5f, 0f, isMoreThanHalf = false, isPositiveArc = false, dx1 = 0f, dy1 = -2.1f)
            lineTo(10.9f, 3.5f)
            horizontalLineTo(5.1f)
            arcToRelative(1.3f, 1.3f, 0f, isMoreThanHalf = false, isPositiveArc = false, dx1 = -1.3f, dy1 = 1.3f)
            close()
            // The hole.
            moveTo(9.1f, 8.1f)
            arcToRelative(1.3f, 1.3f, 0f, isMoreThanHalf = true, isPositiveArc = true, dx1 = -2.6f, dy1 = 0f)
            arcToRelative(1.3f, 1.3f, 0f, isMoreThanHalf = true, isPositiveArc = true, dx1 = 2.6f, dy1 = 0f)
        }
    }

    /** A clock face with an arrow turning back round it: Past calls. */
    val History: ImageVector by lazy {
        lineIcon("History") {
            // The arc, open at the top start, with its arrowhead.
            moveTo(4.6f, 9.2f)
            arcToRelative(8f, 8f, 0f, isMoreThanHalf = true, isPositiveArc = true, dx1 = -0.4f, dy1 = 4.6f)
            moveTo(4.6f, 4.8f)
            verticalLineTo(9.2f)
            horizontalLineTo(9f)
            // The hands.
            moveTo(12f, 7.8f)
            verticalLineTo(12f)
            lineTo(14.8f, 14f)
        }
    }

    /** An arrow pointing back: leaving a past call's details. */
    val ArrowBack: ImageVector by lazy {
        lineIcon("ArrowBack", stroke = 2.2f) {
            moveTo(19.5f, 12f)
            horizontalLineTo(5f)
            moveTo(11f, 6f)
            lineTo(5f, 12f)
            lineTo(11f, 18f)
        }
    }

    /** An arrow pointing forward: the demo card's call to action. */
    val ArrowForward: ImageVector by lazy {
        lineIcon("ArrowForward", stroke = 2.4f) {
            moveTo(4.5f, 12f)
            horizontalLineTo(19f)
            moveTo(13f, 6f)
            lineTo(19f, 12f)
            lineTo(13f, 18f)
        }
    }
}
