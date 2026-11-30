// A stand-in for the live call screen until task 4 builds it: it shows the
// replay's status, hold time and Join and End, so the start card's tap is
// visibly wired. It says plainly that it is not the finished screen.
package site.hammerlimbo.onhold.ui.live

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.ui.components.HonestTag
import site.hammerlimbo.onhold.ui.statusTextRes
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

@Composable
fun LiveCallPlaceholder(viewModel: CallViewModel, onBackToStart: () -> Unit, modifier: Modifier = Modifier) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val live by viewModel.liveCallId.collectAsStateWithLifecycle()
    val signals = OnHoldTheme.signals
    Column(
        modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Column {
            Text(
                text = stringResource(R.string.demo_company),
                style = MaterialTheme.typography.titleLarge,
                color = OnHoldColors.Text,
                modifier = Modifier.semantics { heading() },
            )
            Spacer(Modifier.height(6.dp))
            HonestTag(stringResource(R.string.tag_fictional))
        }
        Text(
            text = stringResource(statusTextRes(state.status)),
            style = MaterialTheme.typography.headlineMedium,
            color = if (state.status == CallStatus.PersonAnswered) signals.green else OnHoldColors.Text,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        Text(
            text = stringResource(R.string.live_hold_time, formatSeconds(state.holdSeconds)),
            style = MaterialTheme.typography.titleMedium,
            color = OnHoldColors.Text2,
        )
        Text(
            text = stringResource(R.string.live_placeholder_note),
            style = MaterialTheme.typography.bodyMedium,
            color = OnHoldColors.Text3,
        )
        if (state.status == CallStatus.PersonAnswered && live != null) {
            Button(
                onClick = { viewModel.join() },
                modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp),
                shape = OnHoldRadii.Join,
                colors = ButtonDefaults.buttonColors(containerColor = signals.green, contentColor = signals.onGreen),
            ) {
                Text(stringResource(R.string.live_join_simulated), style = MaterialTheme.typography.titleLarge)
            }
            Text(
                text = stringResource(R.string.live_join_note),
                style = MaterialTheme.typography.bodySmall,
                color = OnHoldColors.Text2,
            )
        }
        if (live != null) {
            OutlinedButton(onClick = { viewModel.end() }, modifier = Modifier.heightIn(min = 48.dp).align(Alignment.Start)) {
                Text(stringResource(R.string.live_end), style = MaterialTheme.typography.labelLarge, color = OnHoldColors.Text)
            }
        } else if (state.ended) {
            Button(onClick = onBackToStart, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(stringResource(R.string.live_back_to_start), style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

/** m:ss, as the hold timer counts. */
private fun formatSeconds(seconds: Int): String = "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"
