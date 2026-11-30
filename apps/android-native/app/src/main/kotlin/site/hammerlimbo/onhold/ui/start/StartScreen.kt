// The Start destination: the brand row, the headline, the recorded demo call
// drawing its map straight onto the bench, and the one green thing on screen,
// the "Call Cobweb Lane" card. Built from the start screen's shape brief
// (.impeccable/surfaces/...-startscreen-kt-...md): one tap on the card starts
// the replay and opens the live call; there is no "Your own call".
package site.hammerlimbo.onhold.ui.start

import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.ui.AppIcons
import site.hammerlimbo.onhold.ui.StartLayout
import site.hammerlimbo.onhold.ui.components.HonestTag
import site.hammerlimbo.onhold.ui.shouldDock
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldRadii
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme
import site.hammerlimbo.onhold.ui.theme.SeamEdge
import site.hammerlimbo.onhold.ui.theme.benchGrid
import site.hammerlimbo.onhold.ui.theme.stitchedSeam

/** The map's height on a phone, between the headline and the docked card. */
private val PhoneMapMin = 200.dp
private val PhoneMapMax = 360.dp

/** The map's height in the wide single column. */
private val WideMapMin = 280.dp
private val WideMapMax = 560.dp

/** Room the preview's caption and its pause button take under the map, at font scale 1; it grows with the font. */
private val CaptionRoomAtScaleOne = 64.dp

private val CaptionRoom: Dp
    @Composable get() = CaptionRoomAtScaleOne * LocalDensity.current.fontScale.coerceAtLeast(1f)

/** Below this width, a phone's headline steps down too. */
private val NarrowPhone = 400.dp

/** Below this much room, a phone's headline steps down so the card stays on screen. */
private val ShortRoom = 640.dp

/**
 * The start screen. The caller places it inside the navigation and has
 * already consumed the insets the navigation bar or rail covers; this screen
 * pads for the rest (`WindowInsets.safeDrawing`), while the bench runs under
 * the system bars.
 *
 * [callLive] turns the card into "Back to your call". [onCall] is the card's
 * one tap; the caller starts the replay (or asks for the notification
 * permission first) and opens the live call.
 */
@Composable
fun StartScreen(
    layout: StartLayout,
    callLive: Boolean,
    notificationAccess: NotificationAccess,
    onCall: () -> Unit,
    onTurnOnNotifications: () -> Unit,
    modifier: Modifier = Modifier,
    script: PreviewScript = rememberPreviewScript(),
) {
    val demo: @Composable (Modifier) -> Unit = { blockModifier ->
        DemoBlock(callLive, notificationAccess, onCall, onTurnOnNotifications, blockModifier)
    }
    val preview: @Composable (Modifier) -> Unit = { previewModifier -> MapPreview(script, previewModifier) }
    Box(modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
        when (layout) {
            StartLayout.Phone -> PhoneStart(preview, demo)
            StartLayout.WideColumn -> WideColumnStart(preview, demo)
            StartLayout.TwoColumns -> TwoColumnStart(preview, demo)
        }
    }
}

// ----- Layouts -----

/**
 * A phone: header, the map in what's left (200 to 360 dp), then the card
 * docked above the navigation bar behind a seam. At a font size that makes
 * the card taller than 40% of the room, it undocks and everything scrolls.
 */
@Composable
private fun PhoneStart(
    preview: @Composable (Modifier) -> Unit,
    demo: @Composable (Modifier) -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        var blockPx by remember { mutableIntStateOf(0) }
        // Measured against the whole window, as the brief says, not the room left by the bars.
        val docked = shouldDock(blockPx, LocalWindowInfo.current.containerSize.height)
        val headline = headlineStyle(if (maxHeight < ShortRoom || maxWidth < NarrowPhone) 34 else 40)
        val measured = Modifier.onSizeChanged { blockPx = it.height }
        if (docked) {
            Column(Modifier.fillMaxSize()) {
                FittedColumn(
                    header = { Header(headline, it) },
                    preview = preview,
                    mapMin = PhoneMapMin,
                    mapMax = PhoneMapMax,
                    modifier = Modifier.weight(1f).padding(horizontal = 16.dp),
                )
                Box(Modifier.fillMaxWidth().height(14.dp).stitchedSeam(SeamEdge.Top))
                demo(Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 12.dp).then(measured))
            }
        } else {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
            ) {
                Header(headline)
                Spacer(Modifier.height(24.dp))
                preview(Modifier.fillMaxWidth().height(PhoneMapMin + CaptionRoom))
                Spacer(Modifier.height(24.dp))
                demo(measured)
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}

/**
 * The header at the top, then the preview sized to the room left (between
 * [mapMin] and [mapMax], plus its caption) and centred in it. When even the
 * minimum doesn't fit, header and preview scroll together.
 */
@Composable
private fun FittedColumn(
    header: @Composable (Modifier) -> Unit,
    preview: @Composable (Modifier) -> Unit,
    mapMin: Dp,
    mapMax: Dp,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier) {
        val density = LocalDensity.current
        var headerPx by remember { mutableIntStateOf(0) }
        val headerHeight = with(density) { headerPx.toDp() }
        val gaps = 24.dp + 16.dp
        val mapHeight = (maxHeight - headerHeight - gaps - CaptionRoom).coerceIn(mapMin, mapMax)
        val room = maxHeight
        Box(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Column(Modifier.fillMaxWidth().heightIn(min = room)) {
                header(Modifier.onSizeChanged { headerPx = it.height })
                Spacer(Modifier.height(24.dp))
                Spacer(Modifier.weight(1f))
                preview(Modifier.fillMaxWidth().height(mapHeight + CaptionRoom))
                Spacer(Modifier.weight(1f))
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}

/**
 * 7- and 10-inch portrait: one centred column up to 600 dp, the preview much
 * taller, the card under it, not docked; the whole stack centred vertically.
 */
@Composable
private fun WideColumnStart(
    preview: @Composable (Modifier) -> Unit,
    demo: @Composable (Modifier) -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val density = LocalDensity.current
        var headerPx by remember { mutableIntStateOf(0) }
        var blockPx by remember { mutableIntStateOf(0) }
        val room = maxHeight
        val columnWidth = (maxWidth - 64.dp).coerceAtMost(600.dp)
        val headline = headlineStyle(if (columnWidth >= 560.dp) 56 else 48)
        val used = with(density) { (headerPx + blockPx).toDp() } + 32.dp + 32.dp + 48.dp
        val mapHeight = (room - used - CaptionRoom).coerceIn(WideMapMin, WideMapMax)
        Box(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Column(
                Modifier
                    .align(Alignment.TopCenter)
                    .padding(horizontal = 32.dp)
                    .widthIn(max = 600.dp)
                    .fillMaxWidth()
                    .heightIn(min = room),
            ) {
                Spacer(Modifier.weight(1f))
                Spacer(Modifier.height(24.dp))
                Header(headline, Modifier.onSizeChanged { headerPx = it.height })
                Spacer(Modifier.height(32.dp))
                preview(Modifier.fillMaxWidth().height(mapHeight + CaptionRoom))
                Spacer(Modifier.height(32.dp))
                demo(Modifier.onSizeChanged { blockPx = it.height })
                Spacer(Modifier.height(24.dp))
                Spacer(Modifier.weight(1f))
            }
        }
    }
}

/**
 * Expanded width, or a compact height (landscape): brand, headline and card
 * in the start column, vertically centred; the preview large in the end
 * column. About 5 : 7, divided by space: the preview has no frame, so the
 * bench simply continues.
 */
@Composable
private fun TwoColumnStart(
    preview: @Composable (Modifier) -> Unit,
    demo: @Composable (Modifier) -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val room = maxHeight
        val compactHeight = maxHeight < 480.dp
        val startWidth = (maxWidth - 64.dp - 32.dp) * (5f / 12f)
        val headline = headlineStyle(
            when {
                compactHeight -> 28
                startWidth >= 480.dp -> 56
                else -> 48
            },
        )
        Row(
            Modifier.fillMaxSize().padding(horizontal = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(32.dp),
        ) {
            // Centred when it fits. On a phone in landscape it doesn't: the
            // column scrolls from the top, with the smaller headline and an
            // even split, so the green slab still shows in the first view.
            Box(Modifier.weight(if (compactHeight) 6f else 5f).fillMaxHeight().verticalScroll(rememberScrollState())) {
                Column(
                    Modifier.fillMaxWidth().heightIn(min = room).padding(vertical = 16.dp),
                    verticalArrangement = Arrangement.Center,
                ) {
                    Header(headline)
                    Spacer(Modifier.height(if (compactHeight) 16.dp else 40.dp))
                    demo(Modifier)
                }
            }
            Box(Modifier.weight(if (compactHeight) 6f else 7f).fillMaxHeight(), contentAlignment = Alignment.Center) {
                preview(Modifier.fillMaxWidth().heightIn(max = 720.dp).fillMaxHeight().padding(vertical = 16.dp))
            }
        }
    }
}

// ----- Parts -----

/** Display type for the headline at [sizeSp], with balanced heading line breaks. */
@Composable
private fun headlineStyle(sizeSp: Int): TextStyle {
    val type = MaterialTheme.typography
    val base = if (sizeSp >= 48) type.displayLarge else type.displayMedium
    return base.copy(fontSize = sizeSp.sp, lineBreak = LineBreak.Heading)
}

/** The brand row and the headline. */
@Composable
private fun Header(headline: TextStyle, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(
            text = stringResource(R.string.brand),
            style = MaterialTheme.typography.titleLarge,
            color = OnHoldColors.Text,
            modifier = Modifier
                .padding(top = 12.dp)
                .semantics { heading() },
        )
        Spacer(Modifier.height(24.dp))
        Headline(headline)
    }
}

/** "Companies put a robot between you and their people." then, in green on its own line, the turn. */
@Composable
private fun Headline(style: TextStyle) {
    val problem = stringResource(R.string.headline_problem)
    val turn = stringResource(R.string.headline_turn)
    val green = OnHoldTheme.signals.green
    Text(
        text = buildAnnotatedString {
            append(problem)
            append('\n')
            withStyle(SpanStyle(color = green)) { append(turn) }
        },
        style = style,
        color = OnHoldColors.Text,
        modifier = Modifier.semantics { heading() },
    )
}

/** The demo card and, on Android 13+, the line about notifications under it. */
@Composable
private fun DemoBlock(
    callLive: Boolean,
    access: NotificationAccess,
    onCall: () -> Unit,
    onTurnOn: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier.fillMaxWidth()) {
        DemoCard(callLive, onCall)
        NotificationNotice(access, onTurnOn)
    }
}

/**
 * The whole card is one button and one TalkBack stop. Its head is the green
 * slab; under it, the fictional company and the facts of the demo. The green
 * edge is a static soft shadow: the one lit element at rest, because it is
 * the action. Nothing on it moves.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DemoCard(callLive: Boolean, onClick: () -> Unit) {
    val signals = OnHoldTheme.signals
    val shape = OnHoldRadii.DemoCard
    val label = stringResource(if (callLive) R.string.demo_card_live_description else R.string.demo_card_description)
    Column(
        Modifier
            .fillMaxWidth()
            .dropShadow(shape, Shadow(radius = 28.dp, color = signals.greenGlow, offset = DpOffset(0.dp, 8.dp)))
            .clip(shape)
            .background(OnHoldColors.Panel2)
            .border(1.dp, signals.greenEdge, shape)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
    ) {
        Column(Modifier.clearAndSetSemantics { }) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 64.dp)
                    .background(signals.green)
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (callLive) {
                    LiveLight()
                    Spacer(Modifier.width(12.dp))
                }
                Text(
                    text = stringResource(if (callLive) R.string.demo_back_to_call else R.string.demo_call),
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontSize = 22.sp,
                        fontWeight = FontWeight(900),
                        letterSpacing = (-0.02).em,
                    ),
                    color = signals.onGreen,
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(12.dp))
                Icon(AppIcons.ArrowForward, contentDescription = null, tint = signals.onGreen, modifier = Modifier.size(28.dp))
            }
            Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 16.dp)) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.demo_company),
                        style = MaterialTheme.typography.titleMedium,
                        color = OnHoldColors.Text,
                    )
                    HonestTag(stringResource(R.string.tag_fictional))
                }
                Spacer(Modifier.height(8.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    Fact(stringResource(R.string.demo_fact_recorded), last = false)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Fact(stringResource(R.string.demo_fact_agent), last = true)
                        Spacer(Modifier.width(6.dp))
                        HonestTag(stringResource(R.string.tag_simulated))
                        Text(
                            text = "  ·",
                            style = MaterialTheme.typography.bodyMedium,
                            color = OnHoldColors.Text2,
                        )
                    }
                    Fact(stringResource(R.string.demo_fact_minute), last = false)
                    Fact(stringResource(R.string.demo_fact_no_signup), last = true)
                }
            }
        }
    }
}

/**
 * One fact of the demo, in secondary text, followed by a middle dot unless
 * [last]. The dot trails its fact, so a wrapped line never starts with one.
 */
@Composable
private fun Fact(text: String, last: Boolean) {
    Text(
        text = if (last) text else "$text  ·",
        style = MaterialTheme.typography.bodyMedium,
        color = OnHoldColors.Text2,
    )
}

/** A steady green light in a dark socket, so it reads on the green slab: a call is live. */
@Composable
private fun LiveLight() {
    Box(
        Modifier
            .size(14.dp)
            .background(OnHoldColors.Ink, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(7.dp).background(OnHoldTheme.signals.green, CircleShape))
    }
}

/**
 * Android 13+ only. Before the first ask, one quiet line says what the ask is
 * for. Once refused, the call still runs; the line says so and offers "Turn
 * on", which opens the app's notification settings.
 */
@Composable
private fun NotificationNotice(access: NotificationAccess, onTurnOn: () -> Unit) {
    when (access) {
        NotificationAccess.NotAsked -> Text(
            text = stringResource(R.string.notify_will_ask),
            style = MaterialTheme.typography.bodySmall,
            color = OnHoldColors.Text3,
            modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 12.dp),
        )
        NotificationAccess.Denied -> {
            val description = stringResource(R.string.notify_turn_on_description)
            Row(Modifier.padding(start = 4.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = stringResource(R.string.notify_off),
                    style = MaterialTheme.typography.bodySmall,
                    color = OnHoldColors.Text2,
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(8.dp))
                TextButton(
                    onClick = onTurnOn,
                    modifier = Modifier
                        .heightIn(min = 48.dp)
                        .semantics { contentDescription = description },
                    colors = ButtonDefaults.textButtonColors(contentColor = OnHoldColors.Text),
                ) {
                    Text(stringResource(R.string.notify_turn_on), style = MaterialTheme.typography.labelLarge)
                }
            }
        }
        NotificationAccess.NotNeeded, NotificationAccess.Granted -> Unit
    }
}

// ----- Previews -----

@Preview(name = "Start, phone", widthDp = 360, heightDp = 760)
@Composable
private fun StartPhonePreview() {
    OnHoldTheme {
        Box(Modifier.fillMaxSize().benchGrid()) {
            StartScreen(StartLayout.Phone, callLive = false, NotificationAccess.NotAsked, onCall = {}, onTurnOnNotifications = {})
        }
    }
}

@Preview(name = "Start, 10-inch portrait", widthDp = 800, heightDp = 1280)
@Composable
private fun StartWidePreview() {
    OnHoldTheme {
        Box(Modifier.fillMaxSize().benchGrid()) {
            StartScreen(StartLayout.WideColumn, callLive = true, NotificationAccess.Denied, onCall = {}, onTurnOnNotifications = {})
        }
    }
}
