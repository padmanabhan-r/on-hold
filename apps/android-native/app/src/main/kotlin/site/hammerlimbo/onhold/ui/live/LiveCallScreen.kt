// The live call, on a phone (LiveCallScreen.tsx and app.css "Live call"): one
// screen that never scrolls as a whole. The company and the recorded-demo
// note sit at the top, the menu map takes the most height under them, the
// status, hold timer, transcript and "The path so far" scroll beneath it,
// and the bottom band holds End call, or the green join panel when a person
// answers, when the map gives up room so Join fits. Once the call is over the
// outcome and summary join the panels, with a way back to Start.
//
// System Back leaves the screen with the call still running (the start card
// then reads "Back to your call"); only End call ends it, and the bottom band
// says so.
//
// On a Wide_Window the same parts move into a side panel beside the map
// (SidePanelLayout). The cues, the green frame and the End call dialog live
// once, above either layout, so a haptic or the chime never fires twice.
package site.hammerlimbo.onhold.ui.live

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsBottomHeight
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.currentStateAsState
import kotlinx.coroutines.delay
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallScreenState
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.map.LiveMapFrame
import site.hammerlimbo.onhold.ui.LiveLayout
import site.hammerlimbo.onhold.ui.map.MapFocus
import site.hammerlimbo.onhold.ui.map.rememberLiveMapFrame
import site.hammerlimbo.onhold.ui.motion.rememberReducedMotion
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme
import site.hammerlimbo.onhold.ui.theme.SeamEdge
import site.hammerlimbo.onhold.ui.theme.stitchedSeam

/** While a person waits, the chime sounds again this often (AnswerAlert.tsx). */
private const val CHIME_EVERY_MS = 6_000L

@Composable
fun LiveCallScreen(
    viewModel: CallViewModel,
    layout: LiveLayout,
    onBackToStart: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val frame = rememberLiveMapFrame(viewModel)
    val reducedMotion = rememberReducedMotion()
    var confirming by rememberSaveable { mutableStateOf(false) }

    LiveCallCues(viewModel, state)

    val outcome = LiveWords.outcome(state)
    val ended = outcome != null
    val answered = state.status == CallStatus.PersonAnswered && !ended
    val answeredAt = remember(state.lastEvent?.seq, state.lastEvent?.callId) {
        viewModel.delivered.lastOrNull { it.event is CallEventBody.PersonDetected }?.at
    }
    val headSegments = remember(state.mapView) { LiveWords.headSegments(state.mapView) }
    val phase = when {
        ended -> LivePhase.Ended
        answered -> LivePhase.Answered
        else -> LivePhase.Working
    }
    val onEnd = { confirming = true }

    BoxWithConstraints(modifier.fillMaxSize()) {
        val screenHeight = maxHeight.value
        val short = screenHeight <= SHORT_PHONE
        val mapHeight = liveMapHeight(screenHeight, phase)
        if (answered) {
            // The bench warms to green toward the join panel (app.css `.live[data-status='person_answered']`).
            Box(
                Modifier
                    .fillMaxSize()
                    .background(Brush.verticalGradient(listOf(Color.Transparent, OnHoldTheme.signals.green.copy(alpha = 0.14f)))),
            )
        }
        if (layout == LiveLayout.SidePanel) {
            val panelWidth = sidePanelWidth(maxWidth.value)
            SidePanelLayout(
                viewModel = viewModel,
                state = state,
                frame = frame,
                headSegments = headSegments,
                outcome = outcome,
                answeredAt = answeredAt,
                reducedMotion = reducedMotion,
                panelWidth = panelWidth,
                timerSize = sidePanelTimer(panelWidth, screenHeight),
                short = short,
                onEnd = onEnd,
                onBackToStart = onBackToStart,
            )
        } else {
            StackedLayout(
                viewModel = viewModel,
                state = state,
                frame = frame,
                headSegments = headSegments,
                outcome = outcome,
                answeredAt = answeredAt,
                reducedMotion = reducedMotion,
                mapHeight = mapHeight,
                short = short,
                onEnd = onEnd,
                onBackToStart = onBackToStart,
            )
        }
        if (answered && answeredAt != null) {
            AlertFrame(answeredAt = answeredAt, clock = viewModel::now, reducedMotion = reducedMotion)
        }
    }

    if (confirming && !ended) {
        EndCallDialog(
            onConfirm = {
                confirming = false
                viewModel.end()
            },
            onCancel = { confirming = false },
        )
    }
}

/** The phone: the map on top, the panels scrolling under it, and the bottom band. */
@Composable
private fun StackedLayout(
    viewModel: CallViewModel,
    state: CallScreenState,
    frame: LiveMapFrame,
    headSegments: List<String>,
    outcome: CallOutcome?,
    answeredAt: Long?,
    reducedMotion: Boolean,
    mapHeight: Float,
    short: Boolean,
    onEnd: () -> Unit,
    onBackToStart: () -> Unit,
) {
    val ended = outcome != null
    val answered = state.status == CallStatus.PersonAnswered && !ended
    val horizontal = WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)
    Column(Modifier.fillMaxSize()) {
        CallHeader(
            Modifier
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
                .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 14.dp),
        )
        MapPane(
            frame = frame,
            viewModel = viewModel,
            status = state.status,
            headSegments = headSegments,
            focus = if (answered) MapFocus.Here else MapFocus.All,
            reducedMotion = reducedMotion,
            modifier = Modifier
                .fillMaxWidth()
                .height(mapHeight.dp)
                .windowInsetsPadding(horizontal)
                .padding(horizontal = 12.dp),
        )
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .windowInsetsPadding(horizontal),
        ) {
            LivePanels(
                state = state,
                outcome = outcome,
                reducedMotion = reducedMotion,
                timerSize = phoneTimer(short),
                start = 16.dp,
                end = 16.dp,
                onBackToStart = onBackToStart,
            )
        }
        LiveBand(
            viewModel = viewModel,
            state = state,
            outcome = outcome,
            answeredAt = answeredAt,
            reducedMotion = reducedMotion,
            short = short,
            stacked = false,
            onEnd = onEnd,
            insets = WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal),
        )
    }
}

/**
 * A Wide_Window (Requirement 9.1, app.css "Laptop"): the company and the map
 * fill the main area, and the status, hold timer, waveform, transcript, path
 * and the bottom band (End call, or the green join panel) stack in a side
 * panel [panelWidth] dp wide behind a vertical seam. The map keeps the larger
 * part and frames the whole call even while a person answers, since it never
 * gives up room here.
 */
@Composable
private fun SidePanelLayout(
    viewModel: CallViewModel,
    state: CallScreenState,
    frame: LiveMapFrame,
    headSegments: List<String>,
    outcome: CallOutcome?,
    answeredAt: Long?,
    reducedMotion: Boolean,
    panelWidth: Float,
    timerSize: TimerSize,
    short: Boolean,
    onEnd: () -> Unit,
    onBackToStart: () -> Unit,
) {
    Row(Modifier.fillMaxSize()) {
        Column(
            Modifier
                .weight(1f)
                .fillMaxHeight()
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Start + WindowInsetsSides.Bottom)),
        ) {
            CallHeader(Modifier.fillMaxWidth().padding(start = 24.dp, end = 12.dp, top = 20.dp, bottom = 14.dp))
            MapPane(
                frame = frame,
                viewModel = viewModel,
                status = state.status,
                headSegments = headSegments,
                focus = MapFocus.All,
                reducedMotion = reducedMotion,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(start = 24.dp, end = 10.dp, bottom = 24.dp),
            )
        }
        Box(Modifier.fillMaxHeight().width(14.dp).stitchedSeam(SeamEdge.Start))
        Column(
            Modifier
                .width(panelWidth.dp)
                .fillMaxHeight()
                // The panel is on the end side: a start-side cutout is the map's to pad, not the panel's.
                .consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.Start)),
        ) {
            Column(
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.End))
                    .padding(top = 12.dp),
            ) {
                LivePanels(
                    state = state,
                    outcome = outcome,
                    reducedMotion = reducedMotion,
                    timerSize = timerSize,
                    start = 12.dp,
                    end = 24.dp,
                    onBackToStart = onBackToStart,
                )
            }
            LiveBand(
                viewModel = viewModel,
                state = state,
                outcome = outcome,
                answeredAt = answeredAt,
                reducedMotion = reducedMotion,
                short = short,
                stacked = true,
                onEnd = onEnd,
                insets = WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.End),
            )
        }
    }
}

/** The status and hold timer, the transcript, the outcome once the call is over, and "The path so far". */
@Composable
private fun LivePanels(
    state: CallScreenState,
    outcome: CallOutcome?,
    reducedMotion: Boolean,
    timerSize: TimerSize,
    start: Dp,
    end: Dp,
    onBackToStart: () -> Unit,
) {
    StatusPanel(
        status = state.status,
        holdSeconds = state.holdSeconds,
        ended = outcome != null,
        reducedMotion = reducedMotion,
        timerSize = timerSize,
        modifier = Modifier.padding(start = start, end = end, top = 14.dp, bottom = 8.dp),
    )
    TranscriptView(
        line = state.transcript,
        stopped = state.userJoined,
        modifier = Modifier.padding(start = start, end = end, top = 8.dp, bottom = 8.dp),
    )
    if (outcome != null) {
        EndedPanel(
            outcome = outcome,
            summary = LiveWords.summaryText(state, outcome),
            onBackToStart = onBackToStart,
            modifier = Modifier.padding(start = start, end = end, top = 20.dp),
        )
    }
    PathSoFar(state.pathSoFar, Modifier.padding(start = start, end = end, top = 24.dp))
    Spacer(Modifier.height(24.dp))
}

/** The bottom band: the green join panel while a person answers, End call while the call works, nothing once it is over. */
@Composable
private fun LiveBand(
    viewModel: CallViewModel,
    state: CallScreenState,
    outcome: CallOutcome?,
    answeredAt: Long?,
    reducedMotion: Boolean,
    short: Boolean,
    stacked: Boolean,
    onEnd: () -> Unit,
    insets: WindowInsets,
) {
    val ended = outcome != null
    when {
        state.status == CallStatus.PersonAnswered && !ended -> JoinPanel(
            secondsLeft = state.joinSecondsLeft ?: 0,
            requested = state.joinRequested,
            onJoin = { viewModel.join() },
            sinceAnswerMs = answeredAt?.let { viewModel.now() - it } ?: Long.MAX_VALUE,
            reducedMotion = reducedMotion,
            short = short,
        )
        !ended -> LiveFooter(
            joined = state.status == CallStatus.Joined,
            onEnd = onEnd,
            stacked = stacked,
            modifier = Modifier
                .fillMaxWidth()
                .stitchedSeam(SeamEdge.Top)
                .windowInsetsPadding(insets),
        )
        else -> Spacer(Modifier.windowInsetsBottomHeight(WindowInsets.safeDrawing))
    }
}

/**
 * The haptics and the chime: a KeyboardTap on each key press, a Confirm and
 * the chime when a person answers, each once per event (LiveCues), and the
 * chime again every 6 s while the person waits and the screen is showing.
 * Under Reduced_Motion they still fire: they are information, not motion.
 */
@Composable
private fun LiveCallCues(viewModel: CallViewModel, state: CallScreenState) {
    val haptics = LocalHapticFeedback.current
    val chime = rememberAnswerChime()
    // Saved across rotation; a screen opened mid-call starts from what has already happened.
    val start = remember { CueMark.after(viewModel.delivered) }
    var markCall by rememberSaveable { mutableStateOf(start.callId) }
    var markCount by rememberSaveable { mutableIntStateOf(start.count) }
    LaunchedEffect(state) {
        val read = LiveCues.read(CueMark(markCall, markCount), viewModel.delivered, viewModel.now())
        markCall = read.mark.callId
        markCount = read.mark.count
        for (cue in read.cues) {
            when (cue) {
                Cue.KeyPress -> haptics.performHapticFeedback(HapticFeedbackType.KeyboardTap)
                Cue.PersonAnswered -> {
                    haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                    chime?.play()
                }
            }
        }
    }
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val visible = lifecycle.isAtLeast(Lifecycle.State.STARTED)
    val waiting = state.status == CallStatus.PersonAnswered && !state.ended && !state.joinRequested &&
        (state.joinSecondsLeft ?: 0) > 0
    LaunchedEffect(waiting, visible) {
        if (!waiting || !visible) return@LaunchedEffect
        while (true) {
            delay(CHIME_EVERY_MS)
            chime?.play()
        }
    }
}
