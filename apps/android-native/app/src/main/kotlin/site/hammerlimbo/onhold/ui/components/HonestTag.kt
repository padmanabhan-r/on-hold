// The Honest Tag Rule: anything fictional, simulated or not yet available
// carries an outlined uppercase tag next to its name, wherever the name
// appears (DESIGN.md). The same tag is used on the start, saved and plans
// screens.
package site.hammerlimbo.onhold.ui.components

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

/**
 * An outlined amber tag, shown in uppercase and read as written, so TalkBack
 * says "fictional" rather than spelling it. Where the tag sits inside a
 * control with its own label, that label carries the tag's word too.
 */
@Composable
fun HonestTag(text: String, modifier: Modifier = Modifier) {
    val amber = OnHoldTheme.signals.amber
    Text(
        text = text.uppercase(),
        style = MaterialTheme.typography.labelSmall,
        color = amber,
        modifier = modifier
            .semantics { contentDescription = text }
            .border(1.dp, amber, OnHoldRadii.Tag)
            .padding(horizontal = 6.dp, vertical = 2.dp),
    )
}
