// The parts of the live call screen, each its own composable, so the phone
// layout (LiveCallScreen) and the wide window's side panel can arrange the
// same pieces. They follow the web's live call (LiveCallScreen.tsx,
// StatusPanel.tsx, HoldTimer.tsx, TranscriptLine.tsx, MapList.tsx and app.css).
package site.hammerlimbo.onhold.ui.live

import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.foundation.focusable
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.foundation.layout.width
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.core.PathStep
import site.hammerlimbo.onhold.core.TranscriptLine
import site.hammerlimbo.onhold.map.LiveMapFrame
import site.hammerlimbo.onhold.map.MapSignal
import site.hammerlimbo.onhold.map.MapSignals
import site.hammerlimbo.onhold.ui.components.HonestTag
import site.hammerlimbo.onhold.ui.map.MapCanvas
import site.hammerlimbo.onhold.ui.map.MapFocus
import site.hammerlimbo.onhold.ui.motion.HouseEasing
import site.hammerlimbo.onhold.ui.motion.MAP_FRAME_MS
import site.hammerlimbo.onhold.ui.motion.RollingText
import site.hammerlimbo.onhold.ui.motion.fluidSize
import site.hammerlimbo.onhold.ui.motion.pressFeedback
import site.hammerlimbo.onhold.ui.motion.riseTransform
import site.hammerlimbo.onhold.ui.start.openNotificationSettings
import site.hammerlimbo.onhold.ui.statusTextRes
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

/**
 * The company, its Fictional tag, and that this is a recorded demo. While a
 * person answers the note gives way ([note] false), and End call sits at the
 * end of the line ([onEnd]), so there is a way out without competing with
 * Join (the web keeps End call in its top bar then).
 */
@Composable
fun CallHeader(modifier: Modifier = Modifier, note: Boolean = true, onEnd: (() -> Unit)? = null) {
    val copy = callCopy()
    val company = copy.company
    val fictional = stringResource(R.string.tag_fictional)
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.semantics(mergeDescendants = true) { heading() },
            ) {
                Text(
                    text = company,
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontSize = if (note) 21.sp else 18.sp,
                        letterSpacing = (-0.025).em,
                    ),
                    color = OnHoldColors.Text,
                )
                if (copy.fictional) HonestTag(fictional)
            }
            if (copy.reconnecting) {
                // The connection to the server dropped; the call itself goes on and the events resume.
                Text(
                    text = stringResource(R.string.real_reconnecting),
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(650)),
                    color = OnHoldColors.Amber,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            } else if (note && copy.note != null) {
                Text(
                    text = copy.note,
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(650)),
                    color = OnHoldColors.Text3,
                )
            }
        }
        if (onEnd != null) {
            val press = remember { MutableInteractionSource() }
            TextButton(onClick = onEnd, interactionSource = press, modifier = Modifier.pressFeedback(press).heightIn(min = 48.dp)) {
                Text(stringResource(R.string.live_end), style = MaterialTheme.typography.labelLarge, color = OnHoldColors.Text2)
            }
        }
    }
}

/**
 * The menu map in its 16 dp frame, under the head line: the frame takes an
 * amber tint on hold and a green border with a 3 dp halo once a person
 * answers (app.css `.live-map`). [focus] Here frames the node the call is at,
 * for a phone's green moment.
 */
@Composable
fun MapPane(
    frame: LiveMapFrame,
    viewModel: CallViewModel,
    status: CallStatus?,
    headSegments: List<String>,
    focus: MapFocus,
    reducedMotion: Boolean,
    modifier: Modifier = Modifier,
    showHeadLine: Boolean = true,
) {
    val signals = OnHoldTheme.signals
    val signal = MapSignals.signalFor(status)
    val answered = signal == MapSignal.Answered || signal == MapSignal.Joined
    val edge = when {
        answered -> signals.green
        signal == MapSignal.Hold -> signals.amber.copy(alpha = 0.35f)
        else -> OnHoldColors.Line
    }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (showHeadLine && LiveWords.showHeadLine(status) && headSegments.isNotEmpty()) HeadLine(headSegments)
        Box(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .then(if (answered) Modifier.border(3.dp, signals.greenSoft, OnHoldRadii.MapFrame) else Modifier)
                .padding(if (answered) 3.dp else 0.dp)
                .clip(OnHoldRadii.MapFrame)
                .background(OnHoldColors.Canvas)
                .border(1.dp, edge, OnHoldRadii.MapFrame),
        ) {
            MapCanvas(
                frame = frame,
                clock = viewModel::now,
                label = callCopy().mapLabel,
                focus = focus,
                reducedMotion = reducedMotion,
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

/** "Main menu › Billing › Refund queue", the last part in text and bold. */
@Composable
private fun HeadLine(segments: List<String>) {
    val text = buildAnnotatedString {
        segments.forEachIndexed { index, segment ->
            if (index > 0) withStyle(SpanStyle(color = OnHoldColors.Text3)) { append(" \u203A ") }
            if (index == segments.lastIndex) {
                withStyle(SpanStyle(color = OnHoldColors.Text, fontWeight = FontWeight(800))) { append(segment) }
            } else {
                append(segment)
            }
        }
    }
    // Read as a list, not with the "›" separators spoken aloud.
    val spoken = segments.joinToString(", ")
    Text(
        text = text,
        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(650)),
        color = OnHoldColors.Text2,
        modifier = Modifier
            .padding(horizontal = 4.dp)
            .clearAndSetSemantics { contentDescription = spoken },
    )
}

/**
 * The status line over the hold timer and its waveform. The status is read
 * out when it changes, in the same words: "A person answered" at once, the
 * rest politely (StatusPanel.tsx). The once-a-second count is not announced.
 * [held] is the phone's person-answered moment: the hold is over, so the
 * time held sits small at the end of the status line instead of the timer.
 */
@Composable
fun StatusPanel(
    status: CallStatus?,
    holdSeconds: Int,
    ended: Boolean,
    reducedMotion: Boolean,
    timerSize: TimerSize,
    modifier: Modifier = Modifier,
    held: Boolean = false,
) {
    val signals = OnHoldTheme.signals
    val type = OnHoldTheme.type
    val urgent = status == CallStatus.PersonAnswered
    val light = when {
        ended || status == null -> OnHoldColors.Text3
        status == CallStatus.PersonAnswered || status == CallStatus.Joined -> signals.green
        else -> signals.amber
    }
    val playing = status == CallStatus.OnHold
    val idle = holdSeconds == 0 && !playing && !ended
    val label = LiveWords.TIMER_LABEL
    val copy = callCopy()
    // Joined, taken over or ended: the hold is over, so its time shrinks to one line, "Held 0:36" (StatusPanel.tsx).
    val over = ended || status == CallStatus.Joined || status == CallStatus.TakenOver
    val shrunk = held || over
    val showHeld = held || (over && holdSeconds > 0)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        FlowRow(
            itemVerticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            val lightColor by animateColorAsState(light, if (reducedMotion) snap() else tween(400), label = "status-light")
            Box(Modifier.size(9.dp).clip(CircleShape).background(lightColor))
            // The sample opens no line: Join shows where you would be, never a conversation.
            val statusText = stringResource(if (copy.sample && status == CallStatus.Joined) R.string.status_joined_sample else statusTextRes(status))
            // The words rise into place when the status changes; TalkBack reads the new words once.
            AnimatedContent(
                targetState = statusText,
                transitionSpec = { riseTransform(reducedMotion) },
                label = "status",
                modifier = Modifier.clearAndSetSemantics {
                    contentDescription = statusText
                    liveRegion = if (urgent) LiveRegionMode.Assertive else LiveRegionMode.Polite
                },
            ) { words ->
                Text(text = words, style = MaterialTheme.typography.labelLarge, color = OnHoldColors.Text)
            }
            if (showHeld) {
                val heldFor = stringResource(R.string.live_held, LiveWords.formatDuration(holdSeconds))
                val heldSpoken = stringResource(R.string.live_held, LiveWords.spokenDuration(holdSeconds))
                Text(
                    text = "·  $heldFor",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight(650)),
                    color = OnHoldColors.Text2,
                    modifier = Modifier.clearAndSetSemantics { contentDescription = heldSpoken },
                )
            }
        }
        if (shrunk) return@Column
        val spoken = if (idle) {
            stringResource(R.string.live_hold_spoken, label, LiveWords.NOT_ON_HOLD)
        } else {
            stringResource(R.string.live_hold_spoken, label, LiveWords.spokenDuration(holdSeconds))
        }
        Column(
            Modifier.clearAndSetSemantics { contentDescription = spoken },
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = label.uppercase(),
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 12.sp),
                color = OnHoldColors.Text2,
            )
            // The waveform sits beside the timer, and wraps under it in a panel too narrow for both.
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                val timer = when (timerSize) {
                    TimerSize.Regular -> type.timer
                    TimerSize.Wide -> type.timerWide
                    TimerSize.Short -> type.timerShort
                }
                // The digits roll as the hold counts; the timer grows and brightens when the hold music starts.
                val size by animateFloatAsState(
                    targetValue = if (idle) 40f else timer.fontSize.value,
                    animationSpec = if (reducedMotion) snap() else tween(MAP_FRAME_MS, easing = HouseEasing),
                    label = "timer-size",
                )
                val color by animateColorAsState(
                    targetValue = when {
                        idle -> OnHoldColors.Text3
                        playing -> OnHoldColors.Paper
                        else -> OnHoldColors.Text
                    },
                    animationSpec = if (reducedMotion) snap() else tween(MAP_FRAME_MS),
                    label = "timer-colour",
                )
                if (idle) {
                    // No hold yet: said so in words, not a stalled 0:00.
                    Text(LiveWords.NOT_ON_HOLD, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight(750)), color = OnHoldColors.Text3)
                } else {
                    RollingText(
                        text = LiveWords.formatDuration(holdSeconds),
                        style = timer.copy(fontSize = size.sp),
                        color = color,
                        reducedMotion = reducedMotion,
                    )
                }
                Waveform(playing = playing, still = reducedMotion)
            }
        }
    }
}

/**
 * The latest line and who said it, or that transcription stopped when the
 * user joined. A new line rises in as the last one lifts away, and the space
 * it takes grows or shrinks smoothly.
 */
@Composable
fun TranscriptView(line: TranscriptLine?, stopped: Boolean, modifier: Modifier = Modifier, reducedMotion: Boolean = false) {
    val quiet = when {
        stopped -> stringResource(R.string.live_transcript_stopped)
        line == null -> stringResource(R.string.live_transcript_nothing)
        else -> null
    }
    val style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp)
    AnimatedContent(
        targetState = if (quiet != null || line == null) null to quiet.orEmpty() else line to "",
        transitionSpec = { riseTransform(reducedMotion) },
        label = "transcript",
        modifier = modifier.fluidSize(reducedMotion),
    ) { (shown, quietWords) ->
        if (shown == null) {
            Text(quietWords, style = style.copy(fontWeight = FontWeight(600)), color = OnHoldColors.Text2)
            return@AnimatedContent
        }
        val speaker = LiveWords.speaker(shown.speaker, sample = callCopy().sample)
        Text(
            text = buildAnnotatedString {
                withStyle(SpanStyle(color = OnHoldColors.Text, fontWeight = FontWeight(750))) { append("$speaker:") }
                append(" \u201C${shown.text}\u201D")
            },
            style = style,
            color = OnHoldColors.Text2,
            modifier = Modifier.semantics { contentDescription = "$speaker: ${shown.text}" },
        )
    }
}

/** "The path so far": the map as an ordered list of what the assistant did and heard (MapList.tsx). */
@Composable
fun PathSoFar(steps: List<PathStep>, modifier: Modifier = Modifier, title: String? = null) {
    Column(modifier) {
        Text(
            text = title ?: stringResource(R.string.live_path_title),
            style = MaterialTheme.typography.titleMedium.copy(fontSize = 19.sp, fontWeight = FontWeight(850), letterSpacing = (-0.02).em),
            color = OnHoldColors.Text,
            modifier = Modifier.semantics { heading() },
        )
        Spacer(Modifier.height(8.dp))
        if (steps.isEmpty()) {
            Text(stringResource(R.string.live_path_empty), style = MaterialTheme.typography.bodyMedium, color = OnHoldColors.Text2)
            return@Column
        }
        steps.forEachIndexed { index, step -> PathRow(index + 1, step) }
    }
}

@Composable
private fun PathRow(number: Int, step: PathStep) {
    val action = LiveWords.actionWords(step.action)
    val heard = LiveWords.heardWords(step.heard, sample = callCopy().sample)
    Row(
        Modifier
            .fillMaxWidth()
            .clearAndSetSemantics { contentDescription = "Step $number. $action. $heard" }
            .padding(vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            // At least 22 dp, and as large as its number needs at a large font size.
            Modifier
                .border(1.5.dp, OnHoldColors.Text3, CircleShape)
                .square()
                .defaultMinSize(minWidth = 22.dp, minHeight = 22.dp)
                .padding(2.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(number.toString(), style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight(800)), color = OnHoldColors.Text)
        }
        Text(
            text = buildAnnotatedString {
                withStyle(SpanStyle(color = OnHoldColors.Text, fontWeight = FontWeight(750))) { append(action) }
                append(" ")
                append(heard)
            },
            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp),
            color = OnHoldColors.Text2,
            modifier = Modifier.weight(1f),
        )
    }
    Box(Modifier.fillMaxWidth().height(1.dp).background(OnHoldColors.Line))
}

/** Lays its content out in a square as wide as its larger side, content centred. */
private fun Modifier.square(): Modifier = layout { measurable, constraints ->
    val placeable = measurable.measure(constraints)
    val side = maxOf(placeable.width, placeable.height)
    layout(side, side) { placeable.place((side - placeable.width) / 2, (side - placeable.height) / 2) }
}

/** Where the ended panel leads: provided by the live call screen. */
data class EndActions(
    /** The sample: runs it again. A real call: back to New call ("Start another call"). */
    val onPrimary: () -> Unit,
    /** The sample's second way on: the real-call form. */
    val onCallReal: (() -> Unit)? = null,
    /** The company's saved menu, kept once the call ended. */
    val onSeeSaved: (() -> Unit)? = null,
    val onSeePastCalls: (() -> Unit)? = null,
)

val LocalEndActions = staticCompositionLocalOf<EndActions?> { null }

/**
 * Once the call is over it leads with what happened and what to do next
 * (LiveCallScreen.tsx `EndedPanel`): the sample, joined, gets the green
 * "You're through" card; then the summary (TalkBack starts there), the
 * missed line, the honest label, at most two buttons, and the saved menu and
 * past calls as links.
 */
@Composable
fun EndedPanel(
    outcome: CallOutcome,
    summary: String,
    onBackToStart: () -> Unit,
    modifier: Modifier = Modifier,
    onSeePastCalls: (() -> Unit)? = null,
) {
    val copy = callCopy()
    val actions = LocalEndActions.current ?: EndActions(onPrimary = onBackToStart, onSeePastCalls = onSeePastCalls)
    val missed = outcome == CallOutcome.Missed
    val through = copy.sample && outcome == CallOutcome.Joined
    val saved = actions.onSeeSaved != null
    val heading = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { heading.requestFocus() } }
    Column(
        modifier
            .fillMaxWidth()
            .clip(OnHoldRadii.Card)
            .background(OnHoldColors.Panel)
            .border(1.dp, OnHoldColors.Line2, OnHoldRadii.Card)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (through) {
            val green = OnHoldTheme.signals.green
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(OnHoldRadii.Card)
                    .background(green.copy(alpha = 0.16f))
                    .border(1.dp, green.copy(alpha = 0.6f), OnHoldRadii.Card)
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(stringResource(R.string.live_through_title), style = MaterialTheme.typography.titleLarge, color = OnHoldColors.Text)
                Text(stringResource(R.string.live_through_text), style = MaterialTheme.typography.bodyMedium, color = OnHoldColors.Text2)
            }
        }
        Text(
            text = stringResource(R.string.live_summary_title),
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight(850)),
            color = OnHoldColors.Text,
            modifier = Modifier.focusRequester(heading).focusable().semantics { heading() },
        )
        if (missed) {
            Text(
                text = LiveWords.missedText(if (copy.sample) "Morgan" else null, saved),
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight(700)),
                color = OnHoldColors.Text,
            )
        }
        Text(text = summary, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 16.sp), color = OnHoldColors.Text)
        copy.endedNote?.let { honest ->
            Text(
                text = honest,
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(600)),
                color = OnHoldColors.Text3,
            )
        }
        Spacer(Modifier.height(4.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val press = remember { MutableInteractionSource() }
            Button(
                onClick = actions.onPrimary,
                shape = OnHoldRadii.Button,
                interactionSource = press,
                modifier = Modifier.pressFeedback(press).heightIn(min = 48.dp),
            ) {
                val words = when {
                    !copy.sample -> R.string.live_back_to_start
                    missed -> R.string.live_call_again
                    else -> R.string.live_sample_again
                }
                Text(stringResource(words), style = MaterialTheme.typography.labelLarge)
            }
            val callReal = actions.onCallReal
            if (copy.sample && callReal != null) {
                val realPress = remember { MutableInteractionSource() }
                OutlinedButton(
                    onClick = callReal,
                    shape = OnHoldRadii.Button,
                    border = BorderStroke(1.5.dp, OnHoldColors.Line3),
                    interactionSource = realPress,
                    modifier = Modifier.pressFeedback(realPress).heightIn(min = 48.dp),
                ) {
                    Text(stringResource(R.string.live_call_real), style = MaterialTheme.typography.labelLarge, color = OnHoldColors.Text)
                }
            }
        }
        // The payoff, quietly: the menu is kept, and the call too.
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalArrangement = Arrangement.spacedBy(0.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            if (saved) {
                Box(Modifier.size(8.dp).clip(CircleShape).background(OnHoldTheme.signals.green))
                Spacer(Modifier.width(4.dp))
                Text(
                    text = stringResource(R.string.live_saved_menu_note),
                    style = MaterialTheme.typography.bodyMedium,
                    color = OnHoldColors.Text2,
                )
                EndLink(stringResource(R.string.live_see_saved), actions.onSeeSaved!!)
            }
            actions.onSeePastCalls?.let { EndLink(stringResource(R.string.live_see_past_calls), it) }
        }
    }
}

/** A text link on the ended panel, tall enough to tap. */
@Composable
private fun EndLink(words: String, onClick: () -> Unit) {
    val press = remember { MutableInteractionSource() }
    TextButton(
        onClick = onClick,
        contentPadding = PaddingValues(horizontal = 4.dp),
        interactionSource = press,
        modifier = Modifier.pressFeedback(press).heightIn(min = 48.dp),
    ) {
        Text(words, style = MaterialTheme.typography.labelLarge.copy(textDecoration = TextDecoration.Underline), color = OnHoldColors.Text)
    }
}

/**
 * The bottom band while the call works: that the phone can be put down and
 * an alert will come when a person answers, that Back leaves the call
 * running, and End call. With notifications off it says to keep the screen
 * open instead, with a way to turn them on, since nothing could call the
 * user back. After joining, what happened and that the join was simulated.
 */
@Composable
fun LiveFooter(
    joined: Boolean,
    canNotify: Boolean,
    onEnd: () -> Unit,
    modifier: Modifier = Modifier,
    stacked: Boolean = false,
) {
    val context = LocalContext.current
    val copy = callCopy()
    val words: @Composable (Modifier) -> Unit = { wordsModifier ->
        Column(wordsModifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = when {
                    joined -> copy.footJoined
                    canNotify -> copy.footWorking.ifEmpty { stringResource(R.string.live_foot_text) }
                    else -> stringResource(R.string.live_foot_keep_open)
                },
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, fontWeight = FontWeight(600)),
                color = OnHoldColors.Text,
            )
            Text(
                text = if (joined) copy.footJoinedNote else stringResource(R.string.live_foot_back),
                style = MaterialTheme.typography.bodySmall,
                color = OnHoldColors.Text3,
            )
            if (!joined && !canNotify) {
                val press = remember { MutableInteractionSource() }
                val turnOn = stringResource(R.string.notify_turn_on_description)
                TextButton(
                    onClick = { openNotificationSettings(context) },
                    contentPadding = PaddingValues(horizontal = 0.dp),
                    interactionSource = press,
                    modifier = Modifier
                        .pressFeedback(press)
                        .heightIn(min = 48.dp)
                        .semantics { contentDescription = turnOn },
                ) {
                    Text(stringResource(R.string.notify_turn_on), style = MaterialTheme.typography.labelLarge, color = OnHoldTheme.signals.green)
                }
            }
        }
    }
    if (stacked) {
        // The side panel: too narrow for words and End call side by side.
        Column(
            modifier.padding(start = 24.dp, end = 24.dp, top = 18.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            words(Modifier.fillMaxWidth())
            EndCallButton(onEnd)
        }
        return
    }
    Row(
        modifier.padding(start = 16.dp, end = 16.dp, top = 18.dp, bottom = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        words(Modifier.weight(1f))
        EndCallButton(onEnd)
    }
}
