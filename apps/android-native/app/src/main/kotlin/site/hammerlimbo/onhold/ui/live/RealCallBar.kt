// A real call's own controls, above End call: Listen in (receive-only, the
// microphone is never opened) with who's talking, Take over and Hand back.
// Take over makes the server ring this phone; answering it puts the user on
// the line. The pills light from each audio message's `speakers`, held a
// moment so they don't flicker between words; with animations off they cut.
package site.hammerlimbo.onhold.ui.live

import android.os.SystemClock
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.live.LiveCallSession
import site.hammerlimbo.onhold.live.SpeakerLights
import site.hammerlimbo.onhold.ui.motion.pressFeedback
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

/** Which of the bar's controls a status allows. */
internal data class RealControls(val listen: Boolean, val takeOver: Boolean, val handBack: Boolean)

internal fun realControlsFor(status: CallStatus?): RealControls = when (status) {
    null, CallStatus.Dialling, CallStatus.Connected, CallStatus.InMenu, CallStatus.OnHold ->
        RealControls(listen = true, takeOver = true, handBack = false)
    CallStatus.TakenOver -> RealControls(listen = false, takeOver = false, handBack = true)
    else -> RealControls(listen = false, takeOver = false, handBack = false)
}

@Composable
fun RealCallBar(session: LiveCallSession, status: CallStatus?, reducedMotion: Boolean, modifier: Modifier = Modifier) {
    val listening by session.listening.collectAsStateWithLifecycle()
    val controls = realControlsFor(status)
    val haptics = LocalHapticFeedback.current
    val lights = remember(session) { SpeakerLights() }
    var now by remember { mutableLongStateOf(SystemClock.uptimeMillis()) }
    LaunchedEffect(session, listening) {
        if (!listening) {
            lights.clear()
            return@LaunchedEffect
        }
        session.audio.collect { lights.heard(it.assistant, it.company, SystemClock.uptimeMillis()) }
    }
    LaunchedEffect(listening) {
        while (listening) {
            now = SystemClock.uptimeMillis()
            delay(100)
        }
    }
    if (!controls.listen && !controls.takeOver && !controls.handBack) return
    Column(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (controls.handBack) {
            Text(
                stringResource(R.string.real_taken_over),
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight(600)),
                color = OnHoldColors.Text,
            )
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
            if (controls.listen) {
                BarButton(
                    text = stringResource(if (listening) R.string.real_listen_stop else R.string.real_listen),
                    on = listening,
                    tag = "listen-button",
                    onClick = {
                        haptics.performHapticFeedback(HapticFeedbackType.ToggleOn)
                        session.listen(!listening)
                    },
                )
            }
            if (controls.takeOver) {
                BarButton(stringResource(R.string.real_take_over), on = false, tag = "take-over-button", onClick = {
                    haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                    session.takeOver()
                })
            }
            if (controls.handBack) {
                BarButton(stringResource(R.string.real_hand_back), on = false, tag = "hand-back-button", onClick = {
                    haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                    session.handBack()
                })
            }
        }
        if (listening && controls.listen) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SpeakerPill(stringResource(R.string.real_speaking_assistant), lights.assistant(now), reducedMotion)
                SpeakerPill(stringResource(R.string.real_speaking_company), lights.company(now), reducedMotion)
            }
        }
        AnimatedVisibility(
            visible = listening && controls.takeOver,
            enter = if (reducedMotion) fadeIn(snap()) else fadeIn() + expandVertically(),
            exit = if (reducedMotion) fadeOut(snap()) else fadeOut() + shrinkVertically(),
        ) {
            Text(stringResource(R.string.real_take_over_hint), style = MaterialTheme.typography.bodySmall, color = OnHoldColors.Text2)
        }
    }
}

@Composable
private fun BarButton(text: String, on: Boolean, tag: String, onClick: () -> Unit) {
    val press = remember { MutableInteractionSource() }
    val green = OnHoldTheme.signals.green
    OutlinedButton(
        onClick = onClick,
        interactionSource = press,
        shape = RoundedCornerShape(12.dp),
        border = androidx.compose.foundation.BorderStroke(1.dp, if (on) green else OnHoldColors.Line2),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = if (on) green.copy(alpha = 0.14f) else Color.Transparent,
            contentColor = OnHoldColors.Text,
        ),
        modifier = Modifier.pressFeedback(press).heightIn(min = 48.dp).testTag(tag),
    ) {
        Text(text, style = MaterialTheme.typography.labelLarge)
    }
}

@Composable
private fun SpeakerPill(text: String, lit: Boolean, reducedMotion: Boolean) {
    val green = OnHoldTheme.signals.green
    val spec = if (reducedMotion) snap<Color>() else tween(180)
    val dot by animateColorAsState(if (lit) green else OnHoldColors.Line3, spec, label = "speaking dot")
    val edge by animateColorAsState(if (lit) green else OnHoldColors.Line, spec, label = "speaking edge")
    val heard = stringResource(if (lit) R.string.real_speaking_now else R.string.real_speaking_quiet)
    Row(
        Modifier
            .clip(CircleShape)
            .border(1.dp, edge, CircleShape)
            .background(OnHoldColors.Panel2)
            .padding(horizontal = 12.dp, vertical = 6.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = text
                stateDescription = heard
            },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(dot))
        Text(text, style = MaterialTheme.typography.labelMedium, color = if (lit) OnHoldColors.Text else OnHoldColors.Text2)
    }
}
