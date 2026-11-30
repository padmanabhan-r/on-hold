// End call and its confirmation (EndCall.tsx): the call ends only when the
// user confirms; Keep waiting leaves it as it was. The dialog's edge is red,
// and its End call is the app's one destructive button, white on deep red.
package site.hammerlimbo.onhold.ui.live

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.BasicAlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.ui.motion.pressFeedback
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

/** The End call control in the bottom band: neutral, so it never competes with the map. */
@Composable
fun EndCallButton(onClick: () -> Unit, modifier: Modifier = Modifier) {
    val press = remember { MutableInteractionSource() }
    OutlinedButton(
        onClick = onClick,
        shape = OnHoldRadii.Button,
        border = BorderStroke(1.5.dp, OnHoldColors.Line3),
        interactionSource = press,
        modifier = modifier.pressFeedback(press).heightIn(min = 48.dp),
    ) {
        Text(stringResource(R.string.live_end), style = MaterialTheme.typography.labelLarge, color = OnHoldColors.Text)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EndCallDialog(onConfirm: () -> Unit, onCancel: () -> Unit) {
    val signals = OnHoldTheme.signals
    val title = stringResource(R.string.live_end_title)
    BasicAlertDialog(onDismissRequest = onCancel) {
        Surface(
            shape = OnHoldRadii.Card,
            color = OnHoldColors.Panel2,
            border = BorderStroke(1.5.dp, signals.red),
            modifier = Modifier.semantics { paneTitle = title },
        ) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleLarge,
                    color = OnHoldColors.Text,
                    modifier = Modifier.semantics { heading() },
                )
                Text(
                    text = stringResource(R.string.live_end_note),
                    style = MaterialTheme.typography.bodyMedium,
                    color = OnHoldColors.Text2,
                )
                // Material's order: dismiss first, the confirming action at the end.
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    TextButton(onClick = onCancel, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.live_end_keep), style = MaterialTheme.typography.labelLarge, color = OnHoldColors.Text)
                    }
                    Button(
                        onClick = onConfirm,
                        shape = OnHoldRadii.Button,
                        colors = ButtonDefaults.buttonColors(containerColor = signals.redDeep, contentColor = OnHoldColors.White),
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(stringResource(R.string.live_end), style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
    }
}
