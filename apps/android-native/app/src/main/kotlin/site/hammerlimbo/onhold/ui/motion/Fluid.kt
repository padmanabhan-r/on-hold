// The small motions that make the app feel fluid: a spring press on every
// button and card, text that rolls or crossfades instead of snapping, and
// panels that grow and shrink instead of jumping. Each one has its still
// version: with the system's animations removed it is a plain cut.
package site.hammerlimbo.onhold.ui.motion

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.IntSize

/** How far a pressed control sinks. */
private const val PRESSED_SCALE = 0.96f

/**
 * Scales the control down a little while [interactions] report a press and
 * springs it back on release. Pass the same source to the control itself.
 */
@Composable
fun Modifier.pressFeedback(interactions: InteractionSource, reducedMotion: Boolean = LocalReducedMotion.current): Modifier {
    val pressed by interactions.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed && !reducedMotion) PRESSED_SCALE else 1f,
        animationSpec = spring(dampingRatio = 0.55f, stiffness = Spring.StiffnessMedium),
        label = "press",
    )
    return graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

/** Grows and shrinks with the content: a soft spring, or a cut when motion is removed. */
fun Modifier.fluidSize(reducedMotion: Boolean): Modifier = animateContentSize(
    animationSpec = if (reducedMotion) snap() else spring(dampingRatio = 0.9f, stiffness = Spring.StiffnessMediumLow),
)

/** New words rise into place as the old ones lift away; a cut when motion is removed. */
fun riseTransform(reducedMotion: Boolean): ContentTransform = if (reducedMotion) {
    EnterTransition.None togetherWith ExitTransition.None
} else {
    (slideInVertically(tween(320, easing = HouseEasing)) { it / 3 } + fadeIn(tween(240, delayMillis = 60))) togetherWith
        (slideOutVertically(tween(200)) { -it / 4 } + fadeOut(tween(140)))
}

/**
 * Content that fades and rises in the first time it appears (the ended
 * panel, a new list row); there at once when motion is removed.
 */
@Composable
fun Appear(reducedMotion: Boolean, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val state = remember { MutableTransitionState(reducedMotion) }.apply { targetState = true }
    AnimatedVisibility(
        visibleState = state,
        enter = fadeIn(tween(260)) + slideInVertically(tween(360, easing = HouseEasing)) { it / 8 },
        modifier = modifier,
    ) { content() }
}

/**
 * [text] whose characters roll like an odometer when they change: the hold
 * timer counts up without snapping. Each character keeps its place counted
 * from the end, so "9:59" to "10:00" rolls the digits that changed. Tabular
 * figures keep every digit the same width. Still under [reducedMotion].
 */
@Composable
fun RollingText(text: String, style: TextStyle, color: Color, reducedMotion: Boolean, modifier: Modifier = Modifier) {
    if (reducedMotion) {
        Text(text, style = style, color = color, modifier = modifier)
        return
    }
    Row(modifier) {
        text.forEachIndexed { index, char ->
            key(text.length - index) {
                AnimatedContent(
                    targetState = char,
                    transitionSpec = {
                        val sizeSpec: FiniteAnimationSpec<IntSize> = snap()
                        ((slideInVertically(tween(280, easing = HouseEasing)) { it / 2 } + fadeIn(tween(200))) togetherWith
                            (slideOutVertically(tween(220)) { -it / 2 } + fadeOut(tween(160))))
                            .using(SizeTransform(clip = true) { _, _ -> sizeSpec })
                    },
                    label = "digit",
                ) { shown ->
                    Text(shown.toString(), style = style, color = color)
                }
            }
        }
    }
}
