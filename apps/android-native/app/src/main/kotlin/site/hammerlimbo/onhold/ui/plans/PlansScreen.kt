// The Plans tab (PlansScreen.tsx, app.css "Plans"; Requirement 7.3): what
// calls will cost once payments open, from docs/business-model.md. That
// payments aren't open comes first, with the free demo beside it, then the
// price list between two seams, each plan with its Coming soon tag beside its
// name and its price per call, and the terms under it. There is no way to
// pay: no payment button anywhere on the screen. On a Wide_Window the plans
// sit in two columns (Requirement 9.2).
package site.hammerlimbo.onhold.ui.plans

import androidx.annotation.StringRes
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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.ui.components.CardColumnMin
import site.hammerlimbo.onhold.ui.components.HonestTag
import site.hammerlimbo.onhold.ui.components.Page
import site.hammerlimbo.onhold.ui.motion.pressFeedback
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme
import site.hammerlimbo.onhold.ui.theme.SeamEdge
import site.hammerlimbo.onhold.ui.theme.stitchedSeam

/** One plan, as PLANS in PlansScreen.tsx, with what a call comes to on it. */
data class Plan(
    @param:StringRes val name: Int,
    @param:StringRes val price: Int,
    @param:StringRes val per: Int?,
    @param:StringRes val perCall: Int,
    @param:StringRes val detail: Int,
)

val Plans = listOf(
    Plan(R.string.plan_first_name, R.string.plan_first_price, null, R.string.plan_first_per_call, R.string.plan_first_detail),
    Plan(R.string.plan_one_name, R.string.plan_one_price, null, R.string.plan_one_per_call, R.string.plan_one_detail),
    Plan(R.string.plan_three_name, R.string.plan_three_price, null, R.string.plan_three_per_call, R.string.plan_three_detail),
    Plan(R.string.plan_ten_name, R.string.plan_ten_price, null, R.string.plan_ten_per_call, R.string.plan_ten_detail),
    Plan(R.string.plan_plus_name, R.string.plan_plus_price, R.string.plan_plus_per, R.string.plan_plus_per_call, R.string.plan_plus_detail),
)

@Composable
fun PlansScreen(wide: Boolean, onTryDemo: () -> Unit, modifier: Modifier = Modifier) {
    val soon = stringResource(R.string.tag_coming_soon)
    Page(
        title = stringResource(R.string.plans_title),
        lede = stringResource(R.string.plans_lede),
        wide = wide,
        modifier = modifier,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.semantics(mergeDescendants = true) { },
            ) {
                HonestTag(soon)
                Text(
                    text = stringResource(R.string.plans_soon),
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight(600)),
                    color = OnHoldColors.Text2,
                )
            }
            DemoNote(onTryDemo)
        }
        BoxWithConstraints {
            // Two columns only where each keeps a card column's width.
            val twoColumns = wide && maxWidth >= CardColumnMin * 2 + 32.dp
            Column {
                Box(Modifier.fillMaxWidth().height(14.dp).stitchedSeam(SeamEdge.Bottom))
                if (twoColumns) {
                    for ((row, pair) in Plans.chunked(2).withIndex()) {
                        if (row > 0) Hairline()
                        Row(horizontalArrangement = Arrangement.spacedBy(32.dp)) {
                            for (plan in pair) PlanRow(plan, soon, Modifier.weight(1f))
                            // An odd plan out keeps its column's width.
                            if (pair.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                } else {
                    for ((index, plan) in Plans.withIndex()) {
                        if (index > 0) Hairline()
                        PlanRow(plan, soon)
                    }
                }
                Box(Modifier.fillMaxWidth().height(14.dp).stitchedSeam(SeamEdge.Top))
            }
        }
        Text(
            text = stringResource(R.string.plans_terms),
            style = MaterialTheme.typography.bodyMedium,
            color = OnHoldColors.Text3,
            modifier = Modifier.widthIn(max = 620.dp),
        )
    }
}

/** Rows inside a list get a plain hairline; seams are for bands (DESIGN.md, the Stitch rule). */
@Composable
private fun Hairline() {
    Box(Modifier.fillMaxWidth().height(1.dp).background(OnHoldColors.Line))
}

/** A plan: its name with its Coming soon tag, its price and what a call comes to, and what it covers. */
@Composable
private fun PlanRow(plan: Plan, soon: String, modifier: Modifier = Modifier) {
    val name = stringResource(plan.name)
    val price = stringResource(plan.price)
    val per = plan.per?.let { stringResource(it) }
    val perCall = stringResource(plan.perCall)
    val detail = stringResource(plan.detail)
    val spoken = listOf(name, soon, if (per != null) "$price $per" else price, perCall, detail).joinToString(". ")
    Column(
        modifier
            .fillMaxWidth()
            .padding(vertical = 20.dp)
            .clearAndSetSemantics {
                contentDescription = spoken
                heading()
            },
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            FlowRow(
                modifier = Modifier.weight(1f).padding(top = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                Text(text = name, style = MaterialTheme.typography.titleLarge.copy(fontSize = 22.sp), color = OnHoldColors.Text)
                HonestTag(soon)
            }
            Column(horizontalAlignment = Alignment.End) {
                Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = price,
                        style = MaterialTheme.typography.displayMedium.copy(fontSize = 38.sp, lineHeight = 1.em),
                        color = OnHoldColors.Text,
                    )
                    if (per != null) {
                        Text(
                            text = per,
                            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight(650)),
                            color = OnHoldColors.Text2,
                            modifier = Modifier.padding(bottom = 3.dp),
                        )
                    }
                }
                Text(
                    text = perCall,
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight(650)),
                    color = OnHoldColors.Text3,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
        Text(text = detail, style = MaterialTheme.typography.bodyMedium, color = OnHoldColors.Text2)
    }
}

/** The demo stays free: a panel with a green edge and the way to it. */
@Composable
private fun DemoNote(onTryDemo: () -> Unit, modifier: Modifier = Modifier) {
    val green = OnHoldTheme.signals.green
    Column(
        modifier
            .fillMaxWidth()
            .clip(OnHoldRadii.Card)
            .background(OnHoldColors.Panel)
            .border(1.5.dp, green.copy(alpha = 0.45f), OnHoldRadii.Card)
            .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = stringResource(R.string.plans_demo_title),
            style = MaterialTheme.typography.titleMedium.copy(fontSize = 18.sp, fontWeight = FontWeight(800)),
            color = OnHoldColors.Text,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text = stringResource(R.string.plans_demo_text),
            style = MaterialTheme.typography.bodyMedium,
            color = OnHoldColors.Text2,
        )
        val press = remember { MutableInteractionSource() }
        TextButton(
            onClick = onTryDemo,
            contentPadding = PaddingValues(horizontal = 0.dp),
            interactionSource = press,
            modifier = Modifier.pressFeedback(press).heightIn(min = 48.dp),
        ) {
            Text(stringResource(R.string.plans_try_demo), style = MaterialTheme.typography.labelLarge, color = green)
        }
    }
}
