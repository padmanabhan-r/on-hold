// The Saved menus tab (SavedScreen.tsx and app.css "Saved menus and past
// calls"; Requirements 7.2, 5.8, 9.2): each company's saved menu as a card,
// with its map in miniature and its branches in words, and when each was
// confirmed. Cobweb Lane carries its Fictional tag. Cards animate in and out
// (a new call's menu, or Forget), and sit in two columns where two fit.
//
// The screen takes the saved state as a value, so the store screenshots and
// tests render it from fixed data; null is the moment before the first read.
package site.hammerlimbo.onhold.ui.saved

import androidx.compose.material3.OutlinedButton
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.core.EdgeStatus
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.map.MenuOptions
import site.hammerlimbo.onhold.map.NodeNames
import site.hammerlimbo.onhold.store.SavedMenu
import site.hammerlimbo.onhold.store.SavedState
import site.hammerlimbo.onhold.ui.components.CardColumnMin
import site.hammerlimbo.onhold.ui.components.ForgetSavedData
import site.hammerlimbo.onhold.ui.components.HonestTag
import site.hammerlimbo.onhold.ui.components.LazyPage
import site.hammerlimbo.onhold.ui.components.RecordDates
import site.hammerlimbo.onhold.ui.components.companyName
import site.hammerlimbo.onhold.ui.components.isFictional
import site.hammerlimbo.onhold.ui.live.LiveWords
import site.hammerlimbo.onhold.ui.map.StillMap
import site.hammerlimbo.onhold.ui.motion.pressFeedback
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

@Composable
fun SavedMenusScreen(
    saved: SavedState?,
    wide: Boolean,
    onTryDemo: () -> Unit,
    onForget: () -> Unit,
    modifier: Modifier = Modifier,
    /** Calls a real company again, from its saved menu. */
    onCallAgain: ((String) -> Unit)? = null,
) {
    val menus = saved?.menus?.asReversed().orEmpty()
    LazyPage(
        title = stringResource(R.string.saved_title),
        lede = stringResource(R.string.saved_lede),
        wide = wide,
        modifier = modifier,
    ) {
        when {
            saved == null -> Unit
            menus.isEmpty() -> item(key = "empty", span = { GridItemSpan(maxLineSpan) }) {
                EmptyState(
                    title = stringResource(R.string.saved_menus_empty),
                    next = stringResource(R.string.saved_menus_empty_next),
                    action = stringResource(R.string.saved_try_demo),
                    onAction = onTryDemo,
                    modifier = Modifier.animateItem(),
                )
            }
            else -> {
                // Most recently saved first. A lone card on a wide window takes the whole width, its map beside its words.
                val lone = wide && menus.size == 1
                items(menus, key = { "menu:${it.companyId}" }, span = { GridItemSpan(if (lone) maxLineSpan else 1) }) { menu ->
                    CompanyCard(menu, sideBySide = lone, modifier = Modifier.animateItem(), onCallAgain = onCallAgain)
                }
                item(key = "forget", span = { GridItemSpan(maxLineSpan) }) {
                    ForgetSavedData(onForget, Modifier.animateItem().padding(top = 16.dp))
                }
            }
        }
    }
}

/** What a tab says when it has nothing yet, and the way to the demo. */
@Composable
fun EmptyState(title: String, next: String, action: String, onAction: () -> Unit, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(title, style = MaterialTheme.typography.bodyLarge, color = OnHoldColors.Text2)
        Text(next, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp), color = OnHoldColors.Text3)
        val press = remember { MutableInteractionSource() }
        TextButton(
            onClick = onAction,
            contentPadding = PaddingValues(horizontal = 0.dp),
            interactionSource = press,
            modifier = Modifier.pressFeedback(press).heightIn(min = 48.dp),
        ) {
            Text(action, style = MaterialTheme.typography.labelLarge, color = OnHoldTheme.signals.green)
        }
    }
}

/**
 * A company's saved menu: its name, the map in miniature, and each branch in
 * words with what else that menu offered and when a call confirmed it. The
 * words carry everything the small map shows, at the reader's font size.
 * [sideBySide] puts the map beside the words (a lone card on a wide window).
 */
@Composable
private fun CompanyCard(menu: SavedMenu, sideBySide: Boolean, modifier: Modifier = Modifier, onCallAgain: ((String) -> Unit)? = null) {
    val name = menu.companyName ?: companyName(menu.companyId)
    val fictional = isFictional(menu.companyId)
    val spokenName = if (fictional) "$name, ${stringResource(R.string.tag_fictional).lowercase()}" else name
    val view = menu.mapView
    Column(
        modifier
            .fillMaxWidth()
            .clip(OnHoldRadii.Card)
            .background(OnHoldColors.Panel)
            .border(1.5.dp, OnHoldColors.Line, OnHoldRadii.Card)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.clearAndSetSemantics {
                contentDescription = spokenName
                heading()
            },
        ) {
            Text(text = name, style = MaterialTheme.typography.titleLarge, color = OnHoldColors.Text)
            if (fictional) HonestTag(stringResource(R.string.tag_fictional))
        }
        BoxWithConstraints {
            // Side by side only where both halves keep a card column's width.
            if (sideBySide && maxWidth >= CardColumnMin * 2) {
                Row(horizontalArrangement = Arrangement.spacedBy(24.dp), verticalAlignment = Alignment.Top) {
                    StillMap(view, Modifier.weight(1f).height(300.dp))
                    Branches(menu, Modifier.weight(1f))
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    StillMap(view, Modifier.fillMaxWidth().height(240.dp))
                    Branches(menu)
                }
            }
        }
        if (menu.companyName != null && onCallAgain != null) {
            // A real company: call it again, with the company already chosen.
            val press = remember { MutableInteractionSource() }
            OutlinedButton(
                onClick = { onCallAgain(menu.companyId) },
                interactionSource = press,
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, OnHoldColors.Line3),
                modifier = Modifier.pressFeedback(press).heightIn(min = 48.dp),
            ) {
                Text(stringResource(R.string.saved_call_again, name), color = OnHoldColors.Text, style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

/** Each branch the calls took, the other options its menu offered, and when a call confirmed it. */
@Composable
private fun Branches(menu: SavedMenu, modifier: Modifier = Modifier) {
    val view = menu.mapView
    val names = remember(view) { NodeNames.of(view) }
    val prompts = remember(view) { view.nodes.associateBy { it.id } }
    val date = RecordDates.date(menu.savedAt)
    Column(modifier) {
        // The call itself is not a branch: every branch after it is a choice the menu offered.
        for (edge in view.edges.filter { it.action != MapViewAction.Connect }) {
            val action = LiveWords.actionWords(edge.action)
            val to = names[edge.childId].orEmpty()
            // The bundled call's own times are offsets into the recording, so a branch is dated by when it was saved.
            val confirmed = stringResource(
                if (edge.status == EdgeStatus.Superseded) R.string.saved_branch_replaced else R.string.saved_branch_confirmed,
                date,
            )
            val chosen = (edge.action as? MapViewAction.Key)?.keys
            val others = remember(edge) {
                MenuOptions.parse(prompts[edge.parentId]?.text.orEmpty())
                    .filter { it.key != chosen }
                    .joinToString(" · ") { option ->
                        "${option.key} ${NodeNames.shortLabel(option.label).replaceFirstChar { it.uppercaseChar() }}"
                    }
            }
            val offered = if (others.isEmpty()) null else stringResource(R.string.saved_also_offered, others)
            val spoken = stringResource(R.string.saved_branch_spoken, action, to, confirmed) + (offered?.let { " $it." } ?: "")
            Box(Modifier.fillMaxWidth().height(1.dp).background(OnHoldColors.Line))
            Column(
                Modifier
                    .fillMaxWidth()
                    .padding(vertical = 8.dp)
                    .clearAndSetSemantics { contentDescription = spoken },
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                FlowRow(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = "$action → $to",
                        style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, fontWeight = FontWeight(650)),
                        color = OnHoldColors.Text,
                    )
                    Text(text = confirmed, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp), color = OnHoldColors.Text3)
                }
                if (offered != null) {
                    Text(text = offered, style = MaterialTheme.typography.bodySmall, color = OnHoldColors.Text2)
                }
            }
        }
    }
}
