// One past call's details (the app shell's Past calls, then one call): how it
// ended, the company, when, the time on hold, the summary, the path it took
// and that path's map, still and settled. Back (the arrow or the system's
// predictive Back) returns to the list. On a Wide_Window the map sits beside
// the words.
package site.hammerlimbo.onhold.ui.pastcalls

import site.hammerlimbo.onhold.ui.components.shownSummary
import site.hammerlimbo.onhold.ui.components.sample
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.store.CallRecord
import site.hammerlimbo.onhold.ui.AppIcons
import site.hammerlimbo.onhold.ui.components.CardColumnMin
import site.hammerlimbo.onhold.ui.components.HonestTag
import site.hammerlimbo.onhold.ui.components.RecordDates
import site.hammerlimbo.onhold.ui.components.keysPressed
import site.hammerlimbo.onhold.ui.components.isFictional
import site.hammerlimbo.onhold.ui.components.TimingKind
import site.hammerlimbo.onhold.ui.components.timings
import site.hammerlimbo.onhold.ui.components.shownName
import site.hammerlimbo.onhold.ui.components.outcomeTitle
import site.hammerlimbo.onhold.ui.live.LiveWords
import site.hammerlimbo.onhold.ui.live.PathSoFar
import site.hammerlimbo.onhold.ui.map.StillMap
import site.hammerlimbo.onhold.ui.motion.pressFeedback
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

/** [call] is null when it is no longer saved (forgotten from another tab). */
@Composable
fun PastCallScreen(call: CallRecord?, wide: Boolean, onBack: () -> Unit, modifier: Modifier = Modifier) {
    // TalkBack announces the screen by how the call ended as it opens.
    val title = call?.outcomeTitle() ?: stringResource(R.string.past_call_label)
    Box(
        modifier
            .semantics { paneTitle = title }
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .windowInsetsPadding(WindowInsets.safeDrawing),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            Modifier
                .widthIn(max = if (wide) 1040.dp else 640.dp)
                .fillMaxWidth()
                .padding(start = if (wide) 24.dp else 4.dp, end = if (wide) 32.dp else 16.dp, top = 8.dp, bottom = 40.dp),
        ) {
            BackRow(onBack)
            if (call == null) {
                Text(
                    text = stringResource(R.string.past_call_missing),
                    style = MaterialTheme.typography.bodyLarge,
                    color = OnHoldColors.Text2,
                    modifier = Modifier.padding(start = 12.dp, top = 16.dp),
                )
                return@Column
            }
            BoxWithConstraints(Modifier.padding(start = if (wide) 8.dp else 12.dp, top = 8.dp)) {
                // The words beside the map only where both keep a card column's width.
                if (maxWidth >= CardColumnMin * 2) {
                    Row(horizontalArrangement = Arrangement.spacedBy(32.dp)) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(24.dp)) { Facts(call) }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(24.dp)) { MapAndPath(call, mapHeight = 420) }
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(24.dp)) {
                        Facts(call)
                        MapAndPath(call, mapHeight = if (wide) 400 else 320)
                    }
                }
            }
        }
    }
}

@Composable
private fun BackRow(onBack: () -> Unit) {
    val press = remember { MutableInteractionSource() }
    Row(verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = onBack, interactionSource = press, modifier = Modifier.pressFeedback(press)) {
            Icon(AppIcons.ArrowBack, contentDescription = stringResource(R.string.past_call_back), tint = OnHoldColors.Text)
        }
        val label = stringResource(R.string.past_call_label)
        Text(
            text = label.uppercase(),
            style = MaterialTheme.typography.labelMedium,
            color = OnHoldColors.Text2,
            modifier = Modifier.semantics { contentDescription = label },
        )
    }
}

/** How it ended, who and when, the hold time and the summary. */
@Composable
private fun Facts(call: CallRecord) {
    val name = call.shownName()
    val fictional = !call.real && isFictional(call.companyId)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            text = call.outcomeTitle(),
            style = MaterialTheme.typography.headlineMedium,
            color = OnHoldColors.Text,
            modifier = Modifier.semantics { heading() },
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            Text(name, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight(850)), color = OnHoldColors.Text)
            if (fictional) HonestTag(stringResource(R.string.tag_fictional))
            if (call.sample) HonestTag(stringResource(R.string.tag_sample))
        }
        Text(RecordDates.dateTime(call.startedAt), style = MaterialTheme.typography.bodyMedium, color = OnHoldColors.Text2)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(32.dp), verticalAlignment = Alignment.Bottom) {
        // The sample's hold; a real call's length, and its hold only when there was one.
        for (timing in call.timings()) {
            val label = stringResource(if (timing.kind == TimingKind.Hold) R.string.past_call_hold else R.string.past_call_length)
            Stat(label = label, spoken = stringResource(R.string.live_hold_spoken, label, LiveWords.spokenDuration(timing.seconds))) {
                Text(
                    text = LiveWords.formatDuration(timing.seconds),
                    style = OnHoldTheme.type.timerShort.copy(fontSize = 48.sp),
                    color = OnHoldColors.Paper,
                )
            }
        }
        // What the headline doesn't say: the keys On Hold pressed to get through the menu.
        val keys = call.keysPressed().ifEmpty { stringResource(R.string.past_call_no_keys) }
        val keysLabel = stringResource(R.string.past_call_keys)
        Stat(label = keysLabel, modifier = Modifier.weight(1f), spoken = "$keysLabel: $keys") {
            Text(
                text = keys,
                style = OnHoldTheme.type.timerShort.copy(fontSize = 32.sp),
                color = OnHoldColors.Text,
                modifier = Modifier.padding(bottom = 4.dp),
            )
        }
    }
    Column(
        Modifier
            .fillMaxWidth()
            .clip(OnHoldRadii.Card)
            .background(OnHoldColors.Panel)
            .border(1.dp, OnHoldColors.Line2, OnHoldRadii.Card)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val summaryLabel = stringResource(R.string.live_summary_title)
        Text(
            text = summaryLabel.uppercase(),
            style = MaterialTheme.typography.labelMedium,
            color = OnHoldColors.Text2,
            modifier = Modifier.semantics {
                heading()
                contentDescription = summaryLabel
            },
        )
        Text(
            text = call.shownSummary ?: stringResource(R.string.past_call_no_summary),
            style = MaterialTheme.typography.bodyLarge.copy(fontSize = 16.sp),
            color = OnHoldColors.Text,
        )
        if (!call.real && isFictional(call.companyId)) {
            // The tag beside the company already says it is fictional.
            Text(
                text = stringResource(R.string.past_call_simulated),
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(600)),
                color = OnHoldColors.Text3,
            )
        }
    }
}

@Composable
private fun Stat(label: String, modifier: Modifier = Modifier, spoken: String? = null, value: @Composable () -> Unit) {
    Column(
        modifier.then(if (spoken != null) Modifier.clearAndSetSemantics { contentDescription = spoken } else Modifier),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(label.uppercase(), style = MaterialTheme.typography.labelSmall.copy(fontSize = 12.sp, letterSpacing = 0.08.em), color = OnHoldColors.Text2)
        value()
    }
}

/** The map of the path the call took, then the same path in words. */
@Composable
private fun MapAndPath(call: CallRecord, mapHeight: Int) {
    call.mapView?.let { view ->
        Box(
            Modifier
                .fillMaxWidth()
                .height(mapHeight.dp)
                .clip(OnHoldRadii.MapFrame)
                .border(1.dp, OnHoldColors.Line2, OnHoldRadii.MapFrame),
        ) {
            StillMap(view, Modifier.fillMaxSize(), grid = 40.dp)
        }
    }
    PathSoFar(call.path, title = stringResource(R.string.past_call_path))
}
