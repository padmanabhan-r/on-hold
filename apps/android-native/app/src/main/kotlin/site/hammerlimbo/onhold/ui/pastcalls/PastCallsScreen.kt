// The Past calls tab (SavedScreen.tsx's past calls, as a tab of their own in
// the app shell; Requirements 7.1, 7.2, 5.8, 9.2): each call kept on the
// phone as a card with its date, the company, how it ended, the hold time and
// the summary's first lines. A card opens the call's details. Cards animate
// in and out, spring when pressed, and sit in two columns on a Wide_Window.
package site.hammerlimbo.onhold.ui.pastcalls

import site.hammerlimbo.onhold.ui.components.shownSummary
import site.hammerlimbo.onhold.ui.components.sample
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.store.CallRecord
import site.hammerlimbo.onhold.store.SavedState
import site.hammerlimbo.onhold.ui.AppIcons
import site.hammerlimbo.onhold.ui.components.ForgetSavedData
import site.hammerlimbo.onhold.ui.components.HonestTag
import site.hammerlimbo.onhold.ui.components.LazyPage
import site.hammerlimbo.onhold.ui.components.RecordDates
import site.hammerlimbo.onhold.ui.components.outcomeShort
import site.hammerlimbo.onhold.ui.components.reachedPerson
import site.hammerlimbo.onhold.ui.components.isFictional
import site.hammerlimbo.onhold.ui.components.TimingKind
import site.hammerlimbo.onhold.ui.components.timings
import site.hammerlimbo.onhold.ui.components.shownName
import site.hammerlimbo.onhold.ui.live.LiveWords
import site.hammerlimbo.onhold.ui.motion.pressFeedback
import site.hammerlimbo.onhold.ui.saved.EmptyState
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

@Composable
fun PastCallsScreen(
    saved: SavedState?,
    wide: Boolean,
    onOpen: (String) -> Unit,
    onTryDemo: () -> Unit,
    onForget: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val calls = saved?.calls?.asReversed().orEmpty()
    LazyPage(
        title = stringResource(R.string.past_calls_title),
        lede = stringResource(R.string.past_calls_lede),
        wide = wide,
        modifier = modifier,
    ) {
        when {
            saved == null -> Unit
            calls.isEmpty() -> item(key = "empty", span = { GridItemSpan(maxLineSpan) }) {
                EmptyState(
                    title = stringResource(R.string.saved_calls_empty),
                    next = stringResource(R.string.past_calls_empty_next),
                    action = stringResource(R.string.saved_try_demo),
                    onAction = onTryDemo,
                    modifier = Modifier.animateItem(),
                )
            }
            else -> {
                // Newest first.
                items(calls, key = { "call:${it.id}" }) { call ->
                    PastCallCard(call, onOpen = { onOpen(call.id) }, modifier = Modifier.animateItem())
                }
                item(key = "forget", span = { GridItemSpan(maxLineSpan) }) {
                    ForgetSavedData(onForget, Modifier.animateItem().padding(top = 16.dp))
                }
            }
        }
    }
}

/**
 * One past call as a card that opens its details: how it ended first, with
 * its signal (green when a person answered and you joined, a quiet ring
 * otherwise), then the company and when, the summary's first lines, and the
 * time held on the right. One TalkBack stop, read as a button, in the same words.
 */
@Composable
private fun PastCallCard(call: CallRecord, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val name = call.shownName()
    val fictional = !call.real && isFictional(call.companyId)
    val fictionalWord = stringResource(R.string.tag_fictional)
    val sampleWord = stringResource(R.string.tag_sample)
    val outcome = call.outcomeShort()
    // The sample's hold; a real call's hold when there was one, else how long it ran.
    val timing = call.timings().last()
    val hold = LiveWords.formatDuration(timing.seconds)
    val whenText = RecordDates.dateTime(call.startedAt)
    val spoken = stringResource(
        if (timing.kind == TimingKind.Hold) R.string.past_call_spoken else R.string.past_call_spoken_length,
        outcome,
        (if (fictional) "$name, ${fictionalWord.lowercase()}" else name) + if (call.sample) ", ${sampleWord.lowercase()}" else "",
        whenText,
        LiveWords.spokenDuration(timing.seconds),
    ) + (call.shownSummary?.let { " $it" } ?: "")
    val openLabel = stringResource(R.string.past_call_open)
    val press = remember { MutableInteractionSource() }
    Row(
        modifier
            .pressFeedback(press)
            .fillMaxWidth()
            .clip(OnHoldRadii.Card)
            .background(OnHoldColors.Panel)
            // A tappable card's edge a person must find (DESIGN.md, the Visible Boundary Rule).
            .border(1.5.dp, OnHoldColors.Line3, OnHoldRadii.Card)
            // The click's own label and role, so TalkBack says "double-tap to open the call's details".
            .clickable(interactionSource = press, indication = ripple(), onClickLabel = openLabel, role = Role.Button, onClick = onOpen)
            .clearAndSetSemantics { contentDescription = spoken }
            .padding(start = 16.dp, end = 12.dp, top = 16.dp, bottom = 16.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutcomeSignal(call.reachedPerson)
                Text(outcome, style = MaterialTheme.typography.titleLarge, color = OnHoldColors.Text)
            }
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                Text(name, style = MaterialTheme.typography.titleSmall, color = OnHoldColors.Text)
                if (fictional) HonestTag(fictionalWord)
                if (call.sample) HonestTag(stringResource(R.string.tag_sample))
            }
            Text(whenText, style = MaterialTheme.typography.bodySmall, color = OnHoldColors.Text3)
            call.shownSummary?.let {
                Text(
                    text = it,
                    style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp),
                    color = OnHoldColors.Text2,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 2.dp),
                )
            }
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(hold, style = MaterialTheme.typography.titleLarge.copy(fontSize = 22.sp), color = OnHoldColors.Paper)
            Text(
                text = stringResource(if (timing.kind == TimingKind.Hold) R.string.past_call_held else R.string.past_call_length_short).uppercase(),
                style = MaterialTheme.typography.labelSmall,
                color = OnHoldColors.Text2,
            )
            Icon(
                AppIcons.ArrowForward,
                contentDescription = null,
                tint = OnHoldColors.Text2,
                modifier = Modifier.padding(top = 10.dp).size(22.dp),
            )
        }
    }
}

/** Green and filled when a person answered and you joined; a quiet ring for every other ending. */
@Composable
private fun OutcomeSignal(reachedPerson: Boolean) {
    val green = OnHoldTheme.signals.green
    Box(
        Modifier
            .size(10.dp)
            .clip(CircleShape)
            .then(if (reachedPerson) Modifier.background(green) else Modifier.border(1.5.dp, OnHoldColors.Text3, CircleShape)),
    )
}
