// The live call, on a phone (LiveCallScreen.tsx and app.css "Live call"): one
// screen that never scrolls as a whole. The company and the recorded-demo
// note sit at the top, the menu map takes the most height under them, the
// status, hold timer, transcript and "The path so far" scroll beneath it,
// and the bottom band holds End call, or the green join panel when a person
// answers. Then the header and the panels shrink to a line or two, End call
// moves beside the company, and the map keeps the rest. Once the call is
// over the outcome and summary lead the panels, with a way back to Start.
//
// System Back leaves the screen with the call still running (the start card
// then reads "Back to your call"); only End call ends it, and the bottom band
// says so.
//
// On a Wide_Window the same parts move into a side panel beside the map
// (SidePanelLayout). The cues, the green frame and the End call dialog live
// once, above either layout, so a haptic or the chime never fires twice.
package site.hammerlimbo.onhold.ui.live


import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.res.stringResource
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.call.CallKind
import androidx.compose.foundation.ScrollState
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
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.currentStateAsState
import kotlinx.coroutines.delay
import site.hammerlimbo.onhold.call.CallNotifications
import site.hammerlimbo.onhold.call.CallViewModel
import site.hammerlimbo.onhold.core.CallEventBody
import site.hammerlimbo.onhold.core.CallScreenState
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.map.LiveMapFrame
import site.hammerlimbo.onhold.ui.LiveLayout
import site.hammerlimbo.onhold.ui.map.MapFocus
import site.hammerlimbo.onhold.ui.map.rememberLiveMapFrame
import site.hammerlimbo.onhold.ui.motion.Appear
import site.hammerlimbo.onhold.ui.motion.fluidSize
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
    onSeePastCalls: (() -> Unit)? = null,
    onRunSample: (() -> Unit)? = null,
    onCallReal: (() -> Unit)? = null,
    onSeeSaved: (() -> Unit)? = null,
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val sample = callCopy().sample
    val endActions = EndActions(
        onPrimary = if (sample && onRunSample != null) onRunSample else onBackToStart,
        onCallReal = onCallReal,
        onSeeSaved = onSeeSaved,
        onSeePastCalls = onSeePastCalls,
    )
    MorganHello(play = sample && state.userJoined)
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

    val fontScale = LocalDensity.current.fontScale
    CompositionLocalProvider(LocalEndActions provides endActions) {
    BoxWithConstraints(modifier.fillMaxSize()) {
        val screenHeight = maxHeight.value
        // A large font size makes everything taller, so a phone counts as short sooner.
        val short = isShortPhone(screenHeight, fontScale)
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
                onSeePastCalls = onSeePastCalls,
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
                phase = phase,
                screenHeight = screenHeight,
                short = short,
                onEnd = onEnd,
                onBackToStart = onBackToStart,
                onSeePastCalls = onSeePastCalls,
            )
        }
        if (answered && answeredAt != null) {
            AlertFrame(answeredAt = answeredAt, clock = viewModel::now, reducedMotion = reducedMotion)
        }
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

/**
 * The phone: the header, the map, the panels scrolling under it, and the
 * bottom band. The header and the band are measured first, at their full
 * size whatever the font size, so Join never gives up its height or its
 * "Simulated" line; the map and the panels share what is left. While a
 * person answers, the header shrinks to one line with End call beside it,
 * the panels shrink to the status, the time held and the latest line, and
 * the map takes all the rest. TalkBack reaches the join panel first then.
 */
@Composable
private fun StackedLayout(
    viewModel: CallViewModel,
    state: CallScreenState,
    frame: LiveMapFrame,
    headSegments: List<String>,
    outcome: CallOutcome?,
    answeredAt: Long?,
    reducedMotion: Boolean,
    phase: LivePhase,
    screenHeight: Float,
    short: Boolean,
    onEnd: () -> Unit,
    onBackToStart: () -> Unit,
    onSeePastCalls: (() -> Unit)?,
) {
    val answered = phase == LivePhase.Answered
    val horizontal = WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)
    val panelsScroll = rememberScrollState()
    Layout(
        contents = listOf(
            {
                CallHeader(
                    note = !answered,
                    onEnd = if (answered) onEnd else null,
                    modifier = Modifier
                        .fluidSize(reducedMotion)
                        .fillMaxWidth()
                        .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
                        .padding(start = 16.dp, end = if (answered) 4.dp else 16.dp, top = if (answered) 8.dp else 16.dp, bottom = if (answered) 6.dp else 14.dp),
                )
            },
            {
                MapPane(
                    frame = frame,
                    viewModel = viewModel,
                    status = state.status,
                    headSegments = headSegments,
                    // A short phone keeps its room for the map, as the web hides the head line there.
                    showHeadLine = !answered && !short,
                    focus = if (answered) MapFocus.Auto else MapFocus.All,
                    reducedMotion = reducedMotion,
                    modifier = Modifier
                        .fillMaxSize()
                        .windowInsetsPadding(horizontal)
                        .padding(horizontal = 12.dp),
                )
            },
            {
                Column(
                    Modifier
                        .fluidSize(reducedMotion)
                        .fillMaxWidth()
                        .fadeBottomWhileScrollable(panelsScroll)
                        .verticalScroll(panelsScroll)
                        .windowInsetsPadding(horizontal),
                ) {
                    LivePanels(
                        state = state,
                        outcome = outcome,
                        reducedMotion = reducedMotion,
                        timerSize = phoneTimer(short),
                        held = answered,
                        start = 16.dp,
                        end = 16.dp,
                        onBackToStart = onBackToStart,
                        onSeePastCalls = onSeePastCalls,
                    )
                }
            },
            {
                Box(Modifier.semantics { if (answered) traversalIndex = -1f }.fluidSize(reducedMotion)) {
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
            },
        ),
        modifier = Modifier.fillMaxSize().semantics { isTraversalGroup = true },
    ) { (header, map, panels, band), constraints ->
        val width = constraints.maxWidth
        val height = constraints.maxHeight
        val row = Constraints(minWidth = width, maxWidth = width)
        val headerPlaced = header.first().measure(row.copy(maxHeight = height))
        val bandPlaced = band.first().measure(row.copy(maxHeight = (height - headerPlaced.height).coerceAtLeast(0)))
        val room = (height - headerPlaced.height - bandPlaced.height).coerceAtLeast(0)
        val mapFloor = minOf(MAP_FLOOR.roundToPx(), room)
        val mapHeight: Int
        val panelsPlaced: Placeable
        if (answered) {
            // The panels are a few lines now; the map, the hero, takes the rest.
            panelsPlaced = panels.first().measure(row.copy(maxHeight = (room - mapFloor).coerceAtLeast(0)))
            mapHeight = room - panelsPlaced.height
        } else {
            // The web's map height for the screen, while the panels keep room to read (more with a larger font).
            val wanted = liveMapHeight(screenHeight, phase).dp.roundToPx()
            val panelsFloor = (PANELS_FLOOR * maxOf(1f, fontScale)).roundToPx()
            mapHeight = minOf(wanted, room - panelsFloor).coerceAtLeast(mapFloor)
            val rest = (room - mapHeight).coerceAtLeast(0)
            panelsPlaced = panels.first().measure(row.copy(minHeight = rest, maxHeight = rest))
        }
        val mapPlaced = map.first().measure(row.copy(minHeight = mapHeight, maxHeight = mapHeight))
        layout(width, height) {
            headerPlaced.place(0, 0)
            mapPlaced.place(0, headerPlaced.height)
            panelsPlaced.place(0, headerPlaced.height + mapHeight)
            bandPlaced.place(0, height - bandPlaced.height)
        }
    }
}

/** The map never gets less than this on a phone. */
private val MAP_FLOOR = 120.dp

/**
 * Room kept for the panels under the map while the call works (the status
 * and the timer), at font scale 1; it grows in step with the font scale. Not
 * in sp: Android scales large sp sizes less than small ones, and the panels
 * are mostly small text. The rest scrolls, with a fade at the edge, since the
 * map leads.
 */
private val PANELS_FLOOR = 112.dp

/**
 * Fades the last 28 dp of a scrolling column while there is more below, so
 * a line cut at the edge reads as "more to scroll" (the web's mask on `.live__main`).
 */
private fun Modifier.fadeBottomWhileScrollable(state: ScrollState): Modifier = this
    .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
    .drawWithContent {
        drawContent()
        if (state.canScrollForward) {
            val fade = 28.dp.toPx()
            drawRect(
                brush = Brush.verticalGradient(listOf(Color.Black, Color.Transparent), startY = size.height - fade, endY = size.height),
                topLeft = Offset(0f, size.height - fade),
                size = Size(size.width, fade),
                blendMode = BlendMode.DstIn,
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
    onSeePastCalls: (() -> Unit)?,
) {
    Row(Modifier.fillMaxSize()) {
        Column(
            Modifier
                .weight(1f)
                .fillMaxHeight()
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Start + WindowInsetsSides.Bottom)),
        ) {
            val answered = state.status == CallStatus.PersonAnswered && outcome == null
            CallHeader(
                onEnd = if (answered) onEnd else null,
                modifier = Modifier.fillMaxWidth().padding(start = 24.dp, end = 12.dp, top = 20.dp, bottom = 14.dp),
            )
            MapPane(
                frame = frame,
                viewModel = viewModel,
                status = state.status,
                headSegments = headSegments,
                showHeadLine = !short,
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
                    held = false,
                    start = 12.dp,
                    end = 24.dp,
                    onBackToStart = onBackToStart,
                    onSeePastCalls = onSeePastCalls,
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

/**
 * The status and hold timer, the transcript and "The path so far". Once the
 * call is over its outcome and summary come first and the transcript goes,
 * since the call is done. After joining, the status already says that
 * transcription stopped, so the transcript line gives way. [held] is the
 * phone's person-answered moment: the status and the time held in one line
 * and the latest words, so the map and Join get the room.
 */
@Composable
private fun LivePanels(
    state: CallScreenState,
    outcome: CallOutcome?,
    reducedMotion: Boolean,
    timerSize: TimerSize,
    held: Boolean,
    start: Dp,
    end: Dp,
    onBackToStart: () -> Unit,
    onSeePastCalls: (() -> Unit)?,
) {
    if (outcome != null) {
        Appear(reducedMotion) {
            EndedPanel(
                outcome = outcome,
                summary = LiveWords.summaryText(state, outcome, sample = callCopy().sample),
                onBackToStart = onBackToStart,
                onSeePastCalls = onSeePastCalls,
                modifier = Modifier.padding(start = start, end = end, top = 16.dp, bottom = 4.dp),
            )
        }
    }
    StatusPanel(
        status = state.status,
        holdSeconds = state.holdSeconds,
        ended = outcome != null,
        reducedMotion = reducedMotion,
        timerSize = timerSize,
        held = held,
        modifier = Modifier.padding(start = start, end = end, top = if (held) 10.dp else 14.dp, bottom = if (held) 4.dp else 8.dp),
    )
    if (outcome == null && !state.userJoined) {
        TranscriptView(
            line = state.transcript,
            stopped = false,
            reducedMotion = reducedMotion,
            modifier = Modifier.padding(start = start, end = end, top = 8.dp, bottom = 8.dp),
        )
    }
    if (held) {
        Spacer(Modifier.height(8.dp))
        return
    }
    PathSoFar(
        state.pathSoFar,
        Modifier.padding(start = start, end = end, top = 24.dp),
        title = if (outcome != null) stringResource(R.string.live_path_taken) else null,
    )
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
            // -1: a real call whose window hasn't opened yet (the notice is still playing).
            secondsLeft = state.joinSecondsLeft ?: if (viewModel.kind == CallKind.Real) -1 else 0,
            requested = state.joinRequested,
            onJoin = { viewModel.join() },
            sinceAnswerMs = answeredAt?.let { viewModel.now() - it } ?: Long.MAX_VALUE,
            reducedMotion = reducedMotion,
            short = short,
        )
        !ended -> Column(
            Modifier
                .fillMaxWidth()
                .stitchedSeam(SeamEdge.Top)
                .windowInsetsPadding(insets),
        ) {
            // A real call: Listen in, Take over and Hand back, above End call.
            viewModel.real?.let { RealCallBar(it, state.status, reducedMotion) }
            LiveFooter(
                joined = state.status == CallStatus.Joined,
                canNotify = rememberCanNotify(),
                onEnd = onEnd,
                stacked = stacked,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        else -> Spacer(Modifier.windowInsetsBottomHeight(WindowInsets.safeDrawing))
    }
}

/**
 * Whether "A person answered" can reach the user with the app away: the
 * Android 13+ permission and the app's notification switch, re-read each
 * time the screen resumes (the user may have changed them in settings).
 */
@Composable
private fun rememberCanNotify(): Boolean {
    val context = LocalContext.current
    var can by remember(context) { mutableStateOf(CallNotifications.canPost(context)) }
    LifecycleResumeEffect(context) {
        can = CallNotifications.canPost(context)
        onPauseOrDispose { }
    }
    return can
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

/**
 * The sample's one line from Morgan, played once after Join (LiveCallScreen.tsx
 * `useMorganHello`): the end card then says a real call would be talking to
 * them now. A phone that can't play it just shows the card.
 */
@Composable
private fun MorganHello(play: Boolean) {
    val context = LocalContext.current
    var played by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(play) {
        if (!play || played) return@LaunchedEffect
        played = true
        runCatching {
            android.media.MediaPlayer.create(context, R.raw.morgan_hello)?.apply {
                setOnCompletionListener { it.release() }
                start()
            }
        }
    }
}
