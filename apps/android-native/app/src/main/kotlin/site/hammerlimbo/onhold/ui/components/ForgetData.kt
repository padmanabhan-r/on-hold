// Forget saved data (SavedScreen.tsx `.forget`): one quiet button that clears
// every saved menu and past call on the phone, after a confirmation whose
// edge is red and whose Forget is the destructive button, at the end.
package site.hammerlimbo.onhold.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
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

/** The button sits at the start of a row as wide as [modifier] gives it, at its own width. */
@Composable
fun ForgetSavedData(onForget: () -> Unit, modifier: Modifier = Modifier) {
    var asking by rememberSaveable { mutableStateOf(false) }
    val press = remember { MutableInteractionSource() }
    Box(modifier) {
        OutlinedButton(
            onClick = { asking = true },
            shape = OnHoldRadii.Button,
            border = BorderStroke(1.5.dp, OnHoldColors.Line3),
            interactionSource = press,
            modifier = Modifier.pressFeedback(press).heightIn(min = 48.dp),
        ) {
            Text(stringResource(R.string.saved_forget), style = MaterialTheme.typography.labelLarge, color = OnHoldColors.Text)
        }
    }
    if (asking) {
        ForgetDialog(
            onConfirm = {
                asking = false
                onForget()
            },
            onCancel = { asking = false },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ForgetDialog(onConfirm: () -> Unit, onCancel: () -> Unit) {
    val signals = OnHoldTheme.signals
    val title = stringResource(R.string.saved_forget_title)
    BasicAlertDialog(onDismissRequest = onCancel) {
        Surface(
            shape = OnHoldRadii.Card,
            color = OnHoldColors.Panel2,
            border = BorderStroke(1.5.dp, signals.red),
            modifier = Modifier.semantics { paneTitle = title },
        ) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleLarge,
                    color = OnHoldColors.Text,
                    modifier = Modifier.semantics { heading() },
                )
                // Material's order: dismiss first, the confirming action at the end.
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    val keepPress = remember { MutableInteractionSource() }
                    TextButton(onClick = onCancel, interactionSource = keepPress, modifier = Modifier.pressFeedback(keepPress).heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.saved_forget_keep), style = MaterialTheme.typography.labelLarge, color = OnHoldColors.Text)
                    }
                    val forgetPress = remember { MutableInteractionSource() }
                    Button(
                        onClick = onConfirm,
                        shape = OnHoldRadii.Button,
                        colors = ButtonDefaults.buttonColors(containerColor = signals.redDeep, contentColor = OnHoldColors.White),
                        interactionSource = forgetPress,
                        modifier = Modifier.pressFeedback(forgetPress).heightIn(min = 48.dp),
                    ) {
                        Text(stringResource(R.string.saved_forget_confirm), style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
    }
}
