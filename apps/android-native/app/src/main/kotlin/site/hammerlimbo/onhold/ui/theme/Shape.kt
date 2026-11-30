package site.hammerlimbo.onhold.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.ui.unit.dp

/** The corner radii of DESIGN.md, "Shapes". */
object OnHoldRadii {
    val Tag = RoundedCornerShape(4.dp)
    val Control = RoundedCornerShape(8.dp)
    val Button = RoundedCornerShape(10.dp)
    val Card = RoundedCornerShape(14.dp)
    val MapFrame = RoundedCornerShape(16.dp)
    val Join = RoundedCornerShape(18.dp)
    val DemoCard = RoundedCornerShape(20.dp)
}

val OnHoldShapes = Shapes(
    extraSmall = OnHoldRadii.Tag,
    small = OnHoldRadii.Control,
    medium = OnHoldRadii.Button,
    large = OnHoldRadii.Card,
    extraLarge = OnHoldRadii.DemoCard,
)
