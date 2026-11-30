// The parts of the live call screen, each its own composable, so the phone
// layout (LiveCallScreen) and the wide window's side panel can arrange the
// same pieces. They follow the web's live call (LiveCallScreen.tsx,
// StatusPanel.tsx, HoldTimer.tsx, TranscriptLine.tsx, MapList.tsx and app.css).
package site.hammerlimbo.onhold.ui.live

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import site.hammerlimbo.onhold.ui.statusTextRes
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

/** The company, its Fictional tag, and that this is a recorded demo. */
@Composable
fun CallHeader(modifier: Modifier = Modifier) {
    val company = stringResource(R.string.demo_company)
    val fictional = stringResource(R.string.tag_fictional)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.semantics(mergeDescendants = true) { heading() },
        ) {
            Text(
                text = company,
                style = MaterialTheme.typography.titleLarge.copy(fontSize = 21.sp, letterSpacing = (-0.025).em),
                color = OnHoldColors.Text,
            )
            HonestTag(fictional)
        }
        Text(
            text = stringResource(R.string.live_demo_note),
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(650)),
            color = OnHoldColors.Text3,
        )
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
        if (LiveWords.showHeadLine(status) && headSegments.isNotEmpty()) HeadLine(headSegments)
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
                label = stringResource(R.string.live_map_label),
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
    Text(
        text = text,
        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(650)),
        color = OnHoldColors.Text2,
        modifier = Modifier.padding(horizontal = 4.dp),
    )
}

/**
 * The status line over the hold timer and its waveform. The status is read
 * out when it changes, in the same words: "A person answered" at once, the
 * rest politely (StatusPanel.tsx). The once-a-second count is not announced.
 */
@Composable
fun StatusPanel(
    status: CallStatus?,
    holdSeconds: Int,
    ended: Boolean,
    reducedMotion: Boolean,
    timerSize: TimerSize,
    modifier: Modifier = Modifier,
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
    val label = LiveWords.timerLabel(status, ended)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(9.dp).clip(CircleShape).background(light))
            Text(
                text = stringResource(statusTextRes(status)),
                style = MaterialTheme.typography.labelLarge,
                color = OnHoldColors.Text,
                modifier = Modifier.semantics {
                    liveRegion = if (urgent) LiveRegionMode.Assertive else LiveRegionMode.Polite
                },
            )
        }
        val spoken = stringResource(R.string.live_hold_spoken, label, LiveWords.spokenDuration(holdSeconds))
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
                Text(
                    text = LiveWords.formatDuration(holdSeconds),
                    style = if (idle) timer.copy(fontSize = 40.sp) else timer,
                    color = when {
                        idle -> OnHoldColors.Text3
                        playing -> OnHoldColors.Paper
                        else -> OnHoldColors.Text
                    },
                )
                Waveform(playing = playing, still = reducedMotion)
            }
        }
    }
}

/** The latest line and who said it, or that transcription stopped when the user joined. */
@Composable
fun TranscriptView(line: TranscriptLine?, stopped: Boolean, modifier: Modifier = Modifier) {
    val quiet = when {
        stopped -> stringResource(R.string.live_transcript_stopped)
        line == null -> stringResource(R.string.live_transcript_nothing)
        else -> null
    }
    val style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp)
    if (quiet != null || line == null) {
        Text(quiet.orEmpty(), style = style.copy(fontWeight = FontWeight(600)), color = OnHoldColors.Text2, modifier = modifier)
        return
    }
    val speaker = LiveWords.speaker(line.speaker)
    Text(
        text = buildAnnotatedString {
            withStyle(SpanStyle(color = OnHoldColors.Text, fontWeight = FontWeight(750))) { append("$speaker:") }
            append(" \u201C${line.text}\u201D")
        },
        style = style,
        color = OnHoldColors.Text2,
        modifier = modifier.semantics { contentDescription = "$speaker: ${line.text}" },
    )
}

/** "The path so far": the map as an ordered list of what the assistant did and heard (MapList.tsx). */
@Composable
fun PathSoFar(steps: List<PathStep>, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(
            text = stringResource(R.string.live_path_title),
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
    val heard = LiveWords.heardWords(step.heard)
    Row(
        Modifier
            .fillMaxWidth()
            .clearAndSetSemantics { contentDescription = "Step $number. $action. $heard" }
            .padding(vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier.size(22.dp).border(1.5.dp, OnHoldColors.Text3, CircleShape),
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

/** Once the call is over: how it came out, the summary, the honest labels and the way back. */
@Composable
fun EndedPanel(outcome: CallOutcome, summary: String, onBackToStart: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(OnHoldRadii.Card)
            .background(OnHoldColors.Panel)
            .border(1.dp, OnHoldColors.Line2, OnHoldRadii.Card)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = LiveWords.outcomeTitle(outcome),
            style = MaterialTheme.typography.titleLarge,
            color = OnHoldColors.Text,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text = stringResource(R.string.live_summary_title).uppercase(),
            style = MaterialTheme.typography.labelMedium,
            color = OnHoldColors.Text2,
        )
        Text(text = summary, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 16.sp), color = OnHoldColors.Text)
        Text(
            text = stringResource(R.string.live_ended_fictional),
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(600)),
            color = OnHoldColors.Text3,
        )
        Spacer(Modifier.height(4.dp))
        Button(onClick = onBackToStart, shape = OnHoldRadii.Button, modifier = Modifier.heightIn(min = 48.dp)) {
            Text(stringResource(R.string.live_back_to_start), style = MaterialTheme.typography.labelLarge)
        }
    }
}

/**
 * The bottom band while the call works: that the phone can be put down, that
 * Back leaves the call running, and End call. After joining, what happened
 * and that the join was simulated.
 */
@Composable
fun LiveFooter(joined: Boolean, onEnd: () -> Unit, modifier: Modifier = Modifier, stacked: Boolean = false) {
    val words: @Composable (Modifier) -> Unit = { wordsModifier ->
        Column(wordsModifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = stringResource(if (joined) R.string.live_foot_joined else R.string.live_foot_text),
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, fontWeight = FontWeight(600)),
                color = OnHoldColors.Text,
            )
            Text(
                text = stringResource(if (joined) R.string.live_foot_joined_note else R.string.live_foot_back),
                style = MaterialTheme.typography.bodySmall,
                color = OnHoldColors.Text3,
            )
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
