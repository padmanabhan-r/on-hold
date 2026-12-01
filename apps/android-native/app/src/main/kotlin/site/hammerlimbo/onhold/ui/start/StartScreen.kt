// The Start destination: the brand row, the headline, the recorded demo call
// drawing its map straight onto the bench, and the one green thing on screen,
// the "Call Cobweb Lane" card. One tap on the card starts the replay and
// opens the live call; there is no "Your own call".
package site.hammerlimbo.onhold.ui.start

import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.material3.ripple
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
import androidx.compose.material3.Typography
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.runtime.Stable
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.ui.motion.pressFeedback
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

/** The brand row: its top padding and the space under it, before the headline. */
private val BrandTop = 12.dp
private val BrandGap = 24.dp

/** Between the headline and the preview, and under the preview on a phone. */
private val HeaderGap = 20.dp
private val PhoneBottomGap = 12.dp

/** The phone's seam above the docked card. */
private val SeamHeight = 14.dp

/**
 * The map's height on a phone, between the headline and the docked card.
 * The headline steps down until the map gets [PhoneMapComfort]; at its
 * smallest the map takes what's left, down to [PhoneMapFloor]. Below that
 * (a 360 × 640 dp phone, where no whole map fits beside the headline and the
 * card), the headline and a [PhoneMapMin] preview scroll together above the
 * docked card, fading out at the seam.
 */
private val PhoneMapComfort = 240.dp
private val PhoneMapFloor = 88.dp

/** Below this much room for the start screen (a 360 × 640 dp phone), the docked card tightens. */
private val PhoneShortRoom = 560.dp
private val PhoneMapMin = 160.dp
private val PhoneMapMax = 360.dp

/** Headline sizes a phone may use, largest first. */
private val PhoneSizes = intArrayOf(40, 36, 34, 32, 30, 28, 26, 24, 22)

/** Headline sizes beside the preview: expanded width, then a landscape phone. */
private val WideSizes = intArrayOf(56, 52, 48, 44, 40)
private val LandscapeSizes = intArrayOf(34, 32, 30, 28, 26, 24, 22)

/** The map's height in the wide single column. */
private val WideMapMin = 280.dp
private val WideMapMax = 560.dp

/** Room the preview's caption and its pause button take under the map, at font scale 1; it grows with the font. */
private val CaptionRoomAtScaleOne = 64.dp

private val CaptionRoom: Dp
    @Composable get() = CaptionRoomAtScaleOne * LocalDensity.current.fontScale.coerceAtLeast(1f)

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
    onRealCall: (() -> Unit)? = null,
) {
    val demo: @Composable (Modifier, Boolean) -> Unit = { blockModifier, compact ->
        DemoBlock(callLive, notificationAccess, onCall, onTurnOnNotifications, compact, blockModifier, onRealCall)
    }
    val preview: @Composable (Modifier) -> Unit = { previewModifier -> MapPreview(script, previewModifier) }
    val fit = rememberHeaderFit()
    Box(modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
        when (layout) {
            StartLayout.Phone -> PhoneStart(fit, preview, demo)
            StartLayout.WideColumn -> WideColumnStart(script, demo)
            StartLayout.TwoColumns -> TwoColumnStart(fit, preview, demo)
        }
    }
}

// ----- Fitting the headline -----

/**
 * Measures the header (brand row and headline) at a candidate headline size,
 * and the preview's caption, with the real copy and type, so a layout can
 * pick the largest headline that leaves the map and the card their room.
 */
@Stable
private class HeaderFit(
    private val measurer: TextMeasurer,
    private val type: Typography,
    private val brand: String,
    private val headline: AnnotatedString,
    private val status: String,
    private val note: String,
    private val noteStyle: TextStyle,
) {
    fun style(sizeSp: Int): TextStyle = headlineStyle(type, sizeSp)

    /** The header's height in px at headline [sizeSp], [widthPx] wide. */
    fun header(density: Density, sizeSp: Int, widthPx: Int): Int = with(density) {
        val brandHeight = measurer.measure(brand, type.titleLarge, maxLines = 1).size.height
        val headlineHeight = measurer.measure(
            headline,
            style(sizeSp),
            constraints = Constraints(maxWidth = widthPx.coerceAtLeast(1)),
        ).size.height
        (BrandTop + BrandGap).roundToPx() + brandHeight + headlineHeight
    }

    /** The caption under the map, with the gap above it, in px: [MapPreview]'s status line and note beside the 48 dp button. */
    fun caption(density: Density, widthPx: Int): Int = with(density) {
        val textWidth = (widthPx - 56.dp.roundToPx()).coerceAtLeast(1)
        val statusHeight = measurer.measure(
            status,
            type.titleSmall,
            constraints = Constraints(maxWidth = (textWidth - 17.dp.roundToPx()).coerceAtLeast(1)),
        ).size.height
        val noteHeight = measurer.measure(note, noteStyle, constraints = Constraints(maxWidth = textWidth)).size.height
        12.dp.roundToPx() + maxOf(48.dp.roundToPx(), statusHeight + 2.dp.roundToPx() + noteHeight)
    }

    /** The first of [sizes] (largest first) that [accept] takes, else the last. */
    inline fun choose(sizes: IntArray, accept: (Int) -> Boolean): Int = sizes.firstOrNull(accept) ?: sizes.last()
}

@Composable
private fun rememberHeaderFit(): HeaderFit {
    val measurer = rememberTextMeasurer(cacheSize = 32)
    val type = MaterialTheme.typography
    val brand = stringResource(R.string.brand)
    val headline = headlineText()
    // The longest of the preview's status words, so the caption's room never runs short.
    val status = stringResource(R.string.status_on_hold)
    val note = stringResource(R.string.preview_note)
    val noteStyle = PreviewNoteStyle
    return remember(measurer, type, brand, headline, status, note, noteStyle) {
        HeaderFit(measurer, type, brand, headline, status, note, noteStyle)
    }
}

// ----- Layouts -----

/** How a phone with a docked card splits its room: the headline size and the map's height, in px. */
internal data class PhoneMapPlan(val headlineSp: Int, val map: Int, val spare: Int, val scrolls: Boolean)

/**
 * Pure. [mapFor] is the map height a headline size leaves. The largest of
 * [sizes] (largest first) that leaves [comfort] wins, else the smallest. A
 * whole small map beats a large one cut by the seam, so the map takes what is
 * left down to [floor]; below that no whole map fits and the column scrolls
 * with a [scrollingMap]-tall preview. Above [max], the rest ([spare], each
 * side) centres the map between the headline and the seam.
 */
internal fun phoneMapPlan(sizes: IntArray, mapFor: (Int) -> Int, comfort: Int, floor: Int, scrollingMap: Int, max: Int): PhoneMapPlan {
    val size = sizes.firstOrNull { mapFor(it) >= comfort } ?: sizes.last()
    val left = mapFor(size)
    if (left < floor) return PhoneMapPlan(size, scrollingMap, spare = 0, scrolls = true)
    val map = left.coerceAtMost(max)
    return PhoneMapPlan(size, map, spare = (left - map) / 2, scrolls = false)
}

private enum class Slot { Block, Main, Seam, Start, Preview }

/**
 * A phone: the header, the map in what's left (160 to 360 dp), then the card
 * docked above the navigation bar behind a seam. The headline steps down
 * (40 to 22 sp) until the map has room, so the first view shows all three
 * whole on every phone but the shortest. At a font
 * size that makes the card taller than 40% of the window, it undocks; then
 * the header, the card and the preview scroll, in that order, so the card is
 * still in the first view.
 */
@Composable
private fun PhoneStart(
    fit: HeaderFit,
    preview: @Composable (Modifier) -> Unit,
    demo: @Composable (Modifier, Boolean) -> Unit,
) {
    // Measured against the whole window, as the brief says, not the room left by the bars.
    val windowHeight = LocalWindowInfo.current.containerSize.height
    SubcomposeLayout(Modifier.fillMaxSize()) { constraints ->
        val width = constraints.maxWidth
        val height = constraints.maxHeight
        val contentWidth = width - 2 * 16.dp.roundToPx()
        val blockPadding = Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 12.dp)
        // A short phone gets the tighter card, so the map keeps its room.
        val compact = height < PhoneShortRoom.roundToPx()
        val block = subcompose(Slot.Block) { demo(blockPadding, compact) }.single().measure(Constraints(maxWidth = width))
        val caption = fit.caption(this, contentWidth)

        if (shouldDock(block.height, windowHeight)) {
            val room = height - SeamHeight.roundToPx() - block.height
            fun mapFor(size: Int) =
                room - fit.header(this, size, contentWidth) - HeaderGap.roundToPx() - caption - PhoneBottomGap.roundToPx()
            val plan = phoneMapPlan(
                sizes = PhoneSizes,
                mapFor = ::mapFor,
                comfort = PhoneMapComfort.roundToPx(),
                floor = PhoneMapFloor.roundToPx(),
                scrollingMap = PhoneMapMin.roundToPx(),
                max = PhoneMapMax.roundToPx(),
            )
            val size = plan.headlineSp
            val scrolls = plan.scrolls
            val map = plan.map
            val spare = plan.spare
            val main = subcompose(Slot.Main) {
                val style = fit.style(size)
                Column(
                    Modifier
                        .fillMaxSize()
                        .then(if (scrolls) Modifier.fadeBottom(32.dp).verticalScroll(rememberScrollState()) else Modifier)
                        .padding(horizontal = 16.dp),
                ) {
                    Header(style)
                    Spacer(Modifier.height(HeaderGap + spare.toDp()))
                    preview(Modifier.fillMaxWidth().height((map + caption).toDp()))
                    Spacer(Modifier.height(PhoneBottomGap))
                }
            }.single().measure(Constraints.fixed(width, room.coerceAtLeast(0)))
            val seam = subcompose(Slot.Seam) {
                Box(Modifier.fillMaxWidth().height(SeamHeight).stitchedSeam(SeamEdge.Top))
            }.single().measure(Constraints.fixed(width, SeamHeight.roundToPx()))
            layout(width, height) {
                main.place(0, 0)
                seam.place(0, main.height)
                block.place(0, main.height + seam.height)
            }
        } else {
            // A large font: the card would crowd out the screen, so everything
            // scrolls. The card comes before the preview, and the headline is
            // the largest size that still shows the card's green slab at once.
            fun headerFor(size: Int) = fit.header(this, size, contentWidth) + HeaderGap.roundToPx()
            val slab = 88.dp.roundToPx()
            val size = PhoneSizes.firstOrNull { headerFor(it) + block.height <= height }
                ?: fit.choose(PhoneSizes) { headerFor(it) + slab <= height }
            val main = subcompose(Slot.Main) {
                Column(
                    Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp),
                ) {
                    Header(fit.style(size))
                    Spacer(Modifier.height(HeaderGap))
                    demo(Modifier, false)
                    Spacer(Modifier.height(32.dp))
                    preview(Modifier.fillMaxWidth().height(PhoneMapMin + caption.toDp()))
                    Spacer(Modifier.height(16.dp))
                }
            }.single().measure(Constraints.fixed(width, height))
            layout(width, height) { main.place(0, 0) }
        }
    }
}

/**
 * 7- and 10-inch portrait: one centred column up to 600 dp, the preview much
 * taller, the card under it, not docked; the whole stack centred vertically.
 * The preview is as tall as its fitted map, so the 32 dp gaps above and
 * below it are the gaps you see, and its caption lines up with the column.
 */
@Composable
private fun WideColumnStart(
    script: PreviewScript,
    demo: @Composable (Modifier, Boolean) -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val density = LocalDensity.current
        var headerPx by remember { mutableIntStateOf(0) }
        var blockPx by remember { mutableIntStateOf(0) }
        val room = maxHeight
        val columnWidth = (maxWidth - 64.dp).coerceAtMost(600.dp)
        val headline = headlineStyle(MaterialTheme.typography, if (columnWidth >= 560.dp) 56 else 48)
        val used = with(density) { (headerPx + blockPx).toDp() } + 32.dp + 32.dp + 48.dp
        val bounds = script.bounds
        val fittedMap = minOf(bounds.height.dp * MAX_ZOOM, columnWidth * (bounds.height / bounds.width))
        val mapHeight = (room - used - CaptionRoom).coerceIn(WideMapMin, WideMapMax).coerceAtMost(fittedMap)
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
                MapPreview(script, Modifier.fillMaxWidth().height(mapHeight + CaptionRoom), captionToColumn = true)
                Spacer(Modifier.height(32.dp))
                demo(Modifier.onSizeChanged { blockPx = it.height }, false)
                Spacer(Modifier.height(24.dp))
                Spacer(Modifier.weight(1f))
            }
        }
    }
}

/**
 * Expanded width, or a compact height (landscape): brand, headline and card
 * in the start column, vertically centred; the preview in the end column,
 * fitted and centred with its caption under it. About 5 : 7, divided by
 * space: the preview has no frame, so the bench simply continues. The start
 * column is never narrower than the card's one-line green slab needs, and
 * the headline is the largest size that keeps the card in the first view.
 */
@Composable
private fun TwoColumnStart(
    fit: HeaderFit,
    preview: @Composable (Modifier) -> Unit,
    demo: @Composable (Modifier, Boolean) -> Unit,
) {
    SubcomposeLayout(Modifier.fillMaxSize()) { constraints ->
        val width = constraints.maxWidth
        val height = constraints.maxHeight
        val compactHeight = height < 480.dp.roundToPx()
        val side = (if (compactHeight) 24.dp else 32.dp).roundToPx()
        val gutter = (if (compactHeight) 24.dp else 32.dp).roundToPx()
        val vertical = 16.dp.roundToPx()
        val inner = width - 2 * side - gutter
        val share = if (compactHeight) 0.5f else 5f / 12f
        // 320 dp keeps "Call Cobweb Lane" on one line; the preview keeps at least 30%.
        val startWidth = maxOf((inner * share).toInt(), 320.dp.roundToPx()).coerceAtMost((inner * 0.7f).toInt())
        val previewWidth = inner - startWidth
        val gap = (if (compactHeight) 16.dp else 40.dp).roundToPx()
        val block = subcompose(Slot.Block) { demo(Modifier, compactHeight) }.single().measure(Constraints(maxWidth = startWidth))
        val room = height - 2 * vertical
        val size = fit.choose(if (compactHeight) LandscapeSizes else WideSizes) {
            fit.header(this, it, startWidth) + gap + block.height <= room
        }
        val start = subcompose(Slot.Start) {
            // Centred when it fits; otherwise it scrolls from the top.
            Box(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                Column(
                    Modifier.fillMaxWidth().heightIn(min = room.toDp() + 32.dp).padding(vertical = 16.dp),
                    verticalArrangement = Arrangement.Center,
                ) {
                    Header(fit.style(size))
                    Spacer(Modifier.height(gap.toDp()))
                    demo(Modifier, compactHeight)
                }
            }
        }.single().measure(Constraints.fixed(startWidth, height))
        val map = subcompose(Slot.Preview) {
            preview(Modifier.fillMaxSize().padding(vertical = 16.dp))
        }.single().measure(Constraints.fixed(previewWidth.coerceAtLeast(0), height))
        layout(width, height) {
            start.place(side, 0)
            map.place(side + startWidth + gutter, 0)
        }
    }
}

// ----- Parts -----

/** Fades the bottom [height] of what's drawn into the bench behind, to show more lies below. */
private fun Modifier.fadeBottom(height: Dp): Modifier = graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
    .drawWithContent {
        drawContent()
        val fade = height.toPx()
        drawRect(
            Brush.verticalGradient(listOf(Color.Black, Color.Transparent), startY = size.height - fade, endY = size.height),
            topLeft = Offset(0f, size.height - fade),
            size = Size(size.width, fade),
            blendMode = BlendMode.DstIn,
        )
    }

/** Display type for the headline at [sizeSp], with balanced heading line breaks. */
private fun headlineStyle(type: Typography, sizeSp: Int): TextStyle {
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
            maxLines = 1,
            modifier = Modifier
                .padding(top = BrandTop)
                .semantics { heading() },
        )
        Spacer(Modifier.height(BrandGap))
        Text(
            text = headlineText(),
            style = headline,
            color = OnHoldColors.Text,
            modifier = Modifier.semantics { heading() },
        )
    }
}

/** "Companies put a robot between you and their people." then, in green on its own line, the turn. */
@Composable
private fun headlineText(): AnnotatedString {
    val problem = stringResource(R.string.headline_problem)
    val turn = stringResource(R.string.headline_turn)
    val green = OnHoldTheme.signals.green
    return remember(problem, turn, green) {
        buildAnnotatedString {
            append(problem)
            append('\n')
            withStyle(SpanStyle(color = green)) { append(turn) }
        }
    }
}

/** The demo card and, on Android 13+, the line about notifications under it. */
@Composable
private fun DemoBlock(
    callLive: Boolean,
    access: NotificationAccess,
    onCall: () -> Unit,
    onTurnOn: () -> Unit,
    compact: Boolean,
    modifier: Modifier = Modifier,
    onRealCall: (() -> Unit)? = null,
) {
    Column(modifier.fillMaxWidth()) {
        DemoCard(callLive, compact, onCall)
        NotificationNotice(access, compact, onTurnOn)
        if (onRealCall != null && !callLive) {
            // The way to a real company: the Call tab's second page (NewCallScreen).
            val press = remember { MutableInteractionSource() }
            TextButton(
                onClick = onRealCall,
                interactionSource = press,
                modifier = Modifier.pressFeedback(press).heightIn(min = 48.dp).padding(top = if (compact) 2.dp else 6.dp),
            ) {
                Text(stringResource(R.string.start_real_call), style = MaterialTheme.typography.titleSmall, color = OnHoldColors.Text)
            }
        }
    }
}

/**
 * The whole card is one button and one TalkBack stop. Its head is the green
 * slab; under it, the fictional company and the facts of the demo. The green
 * edge is a static soft shadow: the one lit element at rest, because it is
 * the action. Nothing on it moves. [compact] (a short phone, or a phone in
 * landscape) keeps the 64 dp slab and sets the facts a step smaller.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DemoCard(callLive: Boolean, compact: Boolean, onClick: () -> Unit) {
    val signals = OnHoldTheme.signals
    val shape = OnHoldRadii.DemoCard
    val label = stringResource(if (callLive) R.string.demo_card_live_description else R.string.demo_card_description)
    // Keyboard and switch focus: a ring in primary text, which shows on the
    // green slab and on the panel alike (a ripple's focus layer barely shows on green).
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    Column(
        Modifier
            .fillMaxWidth()
            .dropShadow(shape, Shadow(radius = 28.dp, color = signals.greenGlow, offset = DpOffset(0.dp, 8.dp)))
            .clip(shape)
            .background(OnHoldColors.Panel2)
            .clickable(interactionSource = interaction, indication = ripple(), role = Role.Button, onClick = onClick)
            .border(if (focused) 3.dp else 1.dp, if (focused) OnHoldColors.Text else signals.greenEdge, shape)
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
            val type = MaterialTheme.typography
            val side = if (compact) 16.dp else 20.dp
            Column(Modifier.padding(start = side, end = side, top = if (compact) 10.dp else 14.dp, bottom = if (compact) 12.dp else 16.dp)) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.demo_company),
                        style = if (compact) type.titleSmall else type.titleMedium,
                        color = OnHoldColors.Text,
                    )
                    HonestTag(stringResource(R.string.tag_fictional))
                }
                Spacer(Modifier.height(if (compact) 6.dp else 8.dp))
                val facts = if (compact) type.bodySmall else type.bodyMedium
                FactsFlow(
                    style = facts,
                    facts = listOf(
                        { Fact(stringResource(R.string.demo_fact_recorded), facts) },
                        {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Fact(stringResource(R.string.demo_fact_agent), facts)
                                Spacer(Modifier.width(6.dp))
                                HonestTag(stringResource(R.string.tag_simulated))
                            }
                        },
                        { Fact(stringResource(R.string.demo_fact_minute), facts) },
                        { Fact(stringResource(R.string.demo_fact_no_signup), facts) },
                    ),
                )
            }
        }
    }
}

/** One fact of the demo, in secondary text. */
@Composable
private fun Fact(text: String, style: TextStyle) {
    Text(text = text, style = style, color = OnHoldColors.Text2)
}

/**
 * The facts in rows that wrap, with a middle dot between two facts on the
 * same row only, so no row starts or ends with a dot. Each fact is kept
 * whole; rows are 4 dp apart and centred on their tallest fact.
 */
@Composable
private fun FactsFlow(style: TextStyle, facts: List<@Composable () -> Unit>) {
    val dots: @Composable () -> Unit = {
        repeat(facts.size - 1) {
            Text(
                text = "·",
                style = style,
                color = OnHoldColors.Text2,
                modifier = Modifier.padding(horizontal = 6.dp),
            )
        }
    }
    val items: @Composable () -> Unit = { facts.forEach { it() } }
    Layout(contents = listOf(items, dots)) { (itemMeasurables, dotMeasurables), constraints ->
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val itemPlaceables = itemMeasurables.map { it.measure(loose) }
        val dotPlaceables = dotMeasurables.map { it.measure(loose) }
        val rowGap = 4.dp.roundToPx()
        val maxWidth = constraints.maxWidth
        // For each fact: its row, its x, and whether a dot goes before it.
        val row = IntArray(itemPlaceables.size)
        val x = IntArray(itemPlaceables.size)
        val dotBefore = BooleanArray(itemPlaceables.size)
        var current = 0
        var cursor = 0
        itemPlaceables.forEachIndexed { i, item ->
            val dot = if (i > 0) dotPlaceables[i - 1].width else 0
            if (cursor > 0 && cursor + dot + item.width > maxWidth) {
                current++
                cursor = 0
            }
            dotBefore[i] = cursor > 0
            if (dotBefore[i]) cursor += dot
            row[i] = current
            x[i] = cursor
            cursor += item.width
        }
        val rows = current + 1
        val rowHeight = IntArray(rows)
        itemPlaceables.forEachIndexed { i, item -> rowHeight[row[i]] = maxOf(rowHeight[row[i]], item.height) }
        val rowTop = IntArray(rows)
        for (r in 1 until rows) rowTop[r] = rowTop[r - 1] + rowHeight[r - 1] + rowGap
        val width = if (rows > 1) maxWidth else cursor
        val height = rowTop[rows - 1] + rowHeight[rows - 1]
        layout(width.coerceIn(constraints.minWidth, maxWidth), height.coerceIn(constraints.minHeight, constraints.maxHeight)) {
            itemPlaceables.forEachIndexed { i, item ->
                val top = rowTop[row[i]]
                val h = rowHeight[row[i]]
                item.place(x[i], top + (h - item.height) / 2)
                if (dotBefore[i]) {
                    val dot = dotPlaceables[i - 1]
                    dot.place(x[i] - dot.width, top + (h - dot.height) / 2)
                }
            }
        }
    }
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
private fun NotificationNotice(access: NotificationAccess, compact: Boolean, onTurnOn: () -> Unit) {
    when (access) {
        NotificationAccess.NotAsked -> Text(
            text = stringResource(R.string.notify_will_ask),
            style = MaterialTheme.typography.bodySmall.copy(lineBreak = LineBreak.Heading),
            color = OnHoldColors.Text3,
            // On the column's edge, with the card's edge, the headline and the caption.
            modifier = Modifier.padding(top = if (compact) 8.dp else 12.dp),
        )
        NotificationAccess.Denied -> {
            val description = stringResource(R.string.notify_turn_on_description)
            Row(Modifier.padding(top = if (compact) 2.dp else 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = stringResource(R.string.notify_off),
                    style = MaterialTheme.typography.bodySmall.copy(lineBreak = LineBreak.Heading),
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
