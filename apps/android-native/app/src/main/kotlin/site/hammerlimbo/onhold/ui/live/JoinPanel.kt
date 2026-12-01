// The green moment (JoinPanel.tsx and app.css `.join-panel`, `.alert-frame`):
// when a person answers, the band under the map fills with green and rises
// 24 dp into place, a 6 dp green frame rings the whole window and flashes
// once, and Join, ink on green, is by far the largest control on screen. Join
// is simulated in this version and says so on the button and to TalkBack
// (Requirement 5.8). The rise and the flash are timed from the event itself,
// so a rotation never plays them again; under Reduced_Motion neither runs.
package site.hammerlimbo.onhold.ui.live

import androidx.compose.foundation.focusable
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.isActive
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.ui.motion.HouseEasing
import site.hammerlimbo.onhold.ui.motion.pressFeedback
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

private const val RISE_MS = 520
private const val FLASH_MS = 1_300L

/**
 * The join panel. [sinceAnswerMs] is how long ago the person answered, so a
 * panel rebuilt later (rotation) doesn't rise again. [short] is a short phone:
 * the note gives way and Join shrinks, so the countdown and timer stay in view.
 */
@Composable
fun JoinPanel(
    secondsLeft: Int,
    requested: Boolean,
    onJoin: () -> Unit,
    sinceAnswerMs: Long,
    reducedMotion: Boolean,
    short: Boolean,
    modifier: Modifier = Modifier,
) {
    val signals = OnHoldTheme.signals
    val type = OnHoldTheme.type
    val density = LocalDensity.current
    val rise = remember { Animatable(if (reducedMotion || sinceAnswerMs >= RISE_MS) 0f else 24f) }
    LaunchedEffect(Unit) {
        if (rise.value != 0f) rise.animateTo(0f, tween(RISE_MS, easing = HouseEasing))
    }
    val join = remember { FocusRequester() }
    // Join takes focus when it appears, so a keyboard's Enter joins at once (JoinPanel.tsx).
    LaunchedEffect(Unit) { runCatching { join.requestFocus() } }
    val closed = requested || secondsLeft <= 0
    val copy = callCopy()
    // A real call's window opens when the phone is rung, after the notice: until then, say so.
    val waiting = copy.phoneRing && secondsLeft < 0

    Column(
        modifier
            .fillMaxWidth()
            .graphicsLayer { translationY = with(density) { rise.value.dp.toPx() } }
            .background(signals.green)
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
            .padding(start = 16.dp, end = 16.dp, top = if (short) 14.dp else 20.dp, bottom = if (short) 12.dp else 16.dp),
        verticalArrangement = Arrangement.spacedBy(if (short) 8.dp else 12.dp),
    ) {
        FlowRow(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalArrangement = Arrangement.spacedBy(4.dp),
            itemVerticalAlignment = Alignment.Bottom,
        ) {
            Text(
                text = stringResource(R.string.live_join_title),
                style = if (short) type.joinTitle.copy(fontSize = 27.sp) else type.joinTitle,
                color = signals.onGreen,
                modifier = Modifier.semantics { heading() },
            )
            val spoken = when {
                waiting -> stringResource(R.string.real_join_telling)
                requested -> stringResource(R.string.live_joining)
                else -> pluralStringResource(R.plurals.live_join_within_spoken, secondsLeft.coerceAtLeast(0), secondsLeft.coerceAtLeast(0))
            }
            Text(
                text = if (waiting) {
                    buildAnnotatedString { append(stringResource(R.string.real_join_telling)) }
                } else if (requested) {
                    buildAnnotatedString { append(stringResource(R.string.live_joining)) }
                } else {
                    countdown(stringResource(R.string.live_join_within, secondsLeft.toString()), secondsLeft.toString(), short)
                },
                style = MaterialTheme.typography.titleSmall.copy(fontSize = 16.sp, fontWeight = FontWeight(700)),
                color = signals.onGreen2,
                // Readable, not announced each second: the status line already said a person answered.
                modifier = Modifier.clearAndSetSemantics { contentDescription = spoken },
            )
        }
        if (!short) {
            Text(
                text = copy.joinNote,
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 14.sp, fontWeight = FontWeight(600)),
                color = signals.onGreen2,
            )
        }
        if (copy.phoneRing) {
            // A real call: the server rings this phone; answering it and pressing 1 is the join.
            Text(
                text = stringResource(if (waiting) R.string.real_join_soon else R.string.real_join_answer),
                style = if (short) type.join.copy(fontSize = 26.sp) else type.join.copy(fontSize = 32.sp),
                color = signals.onGreen,
                modifier = Modifier.fillMaxWidth().focusRequester(join).focusable(),
            )
            return@Column
        }
        val description = stringResource(if (closed) R.string.live_join_closed_description else R.string.live_join_description)
        val press = remember { MutableInteractionSource() }
        Button(
            onClick = onJoin,
            // Closed once joining is asked for or the window has run out: disabled, so TalkBack says so too.
            enabled = !closed,
            shape = OnHoldRadii.Join,
            interactionSource = press,
            colors = ButtonDefaults.buttonColors(
                containerColor = signals.onGreen,
                contentColor = signals.green,
                // Ink on the darkened green keeps the "Simulated" line readable (4.9:1).
                disabledContainerColor = OnHoldColors.Canvas.copy(alpha = 0.28f),
                disabledContentColor = OnHoldColors.Ink,
            ),
            modifier = Modifier
                .pressFeedback(press, reducedMotion)
                .fillMaxWidth()
                .heightIn(min = if (short) 72.dp else 88.dp)
                .then(
                    if (closed) {
                        Modifier
                    } else {
                        Modifier.dropShadow(
                            OnHoldRadii.Join,
                            Shadow(radius = 28.dp, color = Color.Black.copy(alpha = 0.55f), spread = (-12).dp, offset = DpOffset(0.dp, 14.dp)),
                        )
                    },
                )
                .focusRequester(join)
                .semantics { contentDescription = description },
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.clearAndSetSemantics { }) {
                Text(
                    text = stringResource(R.string.live_join),
                    style = if (short) type.join.copy(fontSize = 28.sp) else type.join,
                )
                Text(
                    text = stringResource(R.string.live_join_simulated).uppercase(),
                    style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.08.em),
                )
            }
        }
    }
}

/** "Join within 27 s", the number large and in ink. */
private fun countdown(text: String, number: String, short: Boolean) = buildAnnotatedString {
    val at = text.indexOf(number)
    if (at < 0) {
        append(text)
        return@buildAnnotatedString
    }
    append(text.substring(0, at))
    withStyle(SpanStyle(color = OnHoldColors.Ink, fontSize = if (short) 24.sp else 30.sp, fontWeight = FontWeight(900), letterSpacing = (-0.03).em)) {
        append(number)
    }
    append(text.substring(at + number.length))
}

/**
 * The window's green frame while a person answers: 6 dp of green with a soft
 * inner glow, flashing green once from 80% over 1.3 s after the answer.
 * Decorative: TalkBack hears the status line instead.
 */
@Composable
fun AlertFrame(answeredAt: Long, clock: () -> Long, reducedMotion: Boolean, modifier: Modifier = Modifier) {
    val green = OnHoldTheme.signals.green
    val flash = remember { mutableFloatStateOf(0f) }
    LaunchedEffect(answeredAt, reducedMotion) {
        if (reducedMotion) {
            flash.floatValue = 0f
            return@LaunchedEffect
        }
        while (isActive) {
            val age = clock() - answeredAt
            if (age >= FLASH_MS) {
                flash.floatValue = 0f
                break
            }
            flash.floatValue = 0.8f * (1f - HouseEasing.transform(age.coerceAtLeast(0L) / FLASH_MS.toFloat()))
            withFrameMillis { }
        }
    }
    Box(
        modifier
            .fillMaxSize()
            .clearAndSetSemantics { }
            .drawBehind {
                if (flash.floatValue > 0f) drawRect(green, alpha = flash.floatValue)
                val glow = 60.dp.toPx()
                val edge = green.copy(alpha = 0.35f)
                drawRect(Brush.verticalGradient(listOf(edge, Color.Transparent), endY = glow))
                drawRect(Brush.verticalGradient(listOf(Color.Transparent, edge), startY = size.height - glow))
                drawRect(Brush.horizontalGradient(listOf(edge, Color.Transparent), endX = glow))
                drawRect(Brush.horizontalGradient(listOf(Color.Transparent, edge), startX = size.width - glow))
            }
            .border(6.dp, green),
    )
}
