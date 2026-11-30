// The start screen's preview: the recorded demo call drawing its own phone
// menu, sped up, straight onto the bench with no frame around it. It plays
// the recording's seven map-changing steps in about 15 s of each 20 s run,
// three runs per visit, then rests on the finished map, still. A 48 dp
// button pauses and resumes it (WCAG 2.2.2) and, once it rests, plays it
// again. Under Reduced_Motion it shows the finished map with no button. To
// TalkBack the map is one described image.
package site.hammerlimbo.onhold.ui.start

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.isActive
import site.hammerlimbo.onhold.R
import site.hammerlimbo.onhold.core.CallStatus
import site.hammerlimbo.onhold.demo.AndroidDemoAssets
import site.hammerlimbo.onhold.ui.map.drawMap
import site.hammerlimbo.onhold.ui.map.fitMap
import site.hammerlimbo.onhold.ui.map.rememberMapPaint
import site.hammerlimbo.onhold.ui.motion.rememberReducedMotion
import site.hammerlimbo.onhold.ui.statusTextRes
import site.hammerlimbo.onhold.ui.theme.OnHoldColors
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme
import site.hammerlimbo.onhold.ui.theme.benchGrid

/** The preview script for the bundled demo recording, built once. */
@Composable
fun rememberPreviewScript(): PreviewScript {
    val context = LocalContext.current
    return remember(context) {
        val assets = AndroidDemoAssets.get(context)
        PreviewScript.from(assets.recording, assets.mapViews.main)
    }
}

/**
 * The preview's clock. Only [time] changes every frame, and only the canvas
 * reads it while drawing, so a running preview redraws without recomposing.
 */
@Stable
private class PreviewClock(playback: PreviewPlayback) {
    var run by mutableIntStateOf(playback.run)
    var fromMs by mutableLongStateOf(playback.fromMs)
    var resting by mutableStateOf(playback.resting)
    val time = mutableLongStateOf(playback.timeMs)

    val playback: PreviewPlayback get() = PreviewPlayback(run, time.longValue, fromMs, resting)

    fun set(next: PreviewPlayback) {
        run = next.run
        fromMs = next.fromMs
        resting = next.resting
        time.longValue = next.timeMs
    }
}

/**
 * The animated preview of a menu map drawing itself. Give it a height: the
 * map is fitted to what the caption leaves (never zoomed past 1.35x), and
 * the map and its caption are centred together in the space given.
 *
 * [captionToColumn] keeps the caption as wide as the space given, so it
 * lines up with the headline and the card in a shared column; otherwise, on
 * a wide window, the caption takes the map's width.
 */
@Composable
fun MapPreview(
    script: PreviewScript,
    modifier: Modifier = Modifier,
    captionToColumn: Boolean = false,
    reducedMotion: Boolean = rememberReducedMotion(),
) {
    val clock = remember(script) { PreviewClock(PreviewPlayback.visit(script)) }
    var paused by remember { mutableStateOf(false) }
    var resumed by remember { mutableStateOf(false) }
    // Each time the screen is resumed (opened, or come back to) is a new
    // visit: three runs from the opening. Nothing plays while it isn't.
    LifecycleResumeEffect(script) {
        clock.set(PreviewPlayback.visit(script))
        paused = false
        resumed = true
        onPauseOrDispose { resumed = false }
    }
    val still = reducedMotion || clock.resting
    val playing = resumed && !paused && !still
    LaunchedEffect(playing) {
        if (!playing) return@LaunchedEffect
        var last = withFrameMillis { it }
        while (isActive && !clock.resting) {
            withFrameMillis { frame ->
                clock.set(clock.playback.advance(frame - last))
                last = frame
            }
        }
    }

    val beat by remember(script, clock) { derivedStateOf { script.beatAt(clock.time.longValue) } }
    val showing = if (still) script.beats.last() else script.beats[beat]
    val then = stringResource(R.string.preview_keys_then)
    val description = stringResource(R.string.preview_map_description, script.pathKeys.joinToString(then))
    val paint = rememberMapPaint()

    BoxWithConstraints(modifier) {
        // The canvas is as tall as the fitted map, so the caption sits right
        // under it at every size; on a wide window the caption takes the
        // map's width, so the two read as one block.
        val bounds = script.bounds
        val captionRoom = 64.dp * LocalDensity.current.fontScale.coerceAtLeast(1f)
        val mapWidth = bounds.width.dp * MAX_ZOOM
        val mapHeight = bounds.height.dp * MAX_ZOOM
        val fitWidth = minOf(maxWidth, mapWidth, (maxHeight - captionRoom) * (bounds.width / bounds.height))
        val columnWidth = if (captionToColumn || maxWidth < 480.dp) maxWidth else fitWidth.coerceIn(320.dp, maxWidth)
        Column(Modifier.align(Alignment.Center).width(columnWidth)) {
            Canvas(
                Modifier
                    .weight(1f, fill = false)
                    .fillMaxWidth()
                    .height(minOf(mapHeight, columnWidth * (bounds.height / bounds.width)))
                    .semantics {
                        contentDescription = description
                        role = Role.Image
                    },
            ) {
                val scene = if (still) script.finished else script.sceneAt(clock.playback)
                val now = if (still) 0L else clock.time.longValue
                drawMap(scene, now, fitMap(script.bounds, size, density, MAX_ZOOM), paint)
            }
            Spacer(Modifier.height(12.dp))
            Caption(
                showing = showing,
                still = still,
                reducedMotion = reducedMotion,
                clock = clock,
                paused = paused,
                narrow = columnWidth < NARROW_CAPTION,
                onPausedChange = { paused = it },
            )
        }
    }
}

/** The map's largest zoom, as the web's fit. */
internal const val MAX_ZOOM = 1.35f

/**
 * Below this width (a phone in landscape gives the preview about 150 dp),
 * the button moves under the words, so the words get the whole width.
 */
private val NARROW_CAPTION = 240.dp

/** The note under the status line: balanced, so a two-line note never ends on one word. */
internal val PreviewNoteStyle: TextStyle
    @Composable get() = MaterialTheme.typography.bodySmall.copy(lineBreak = LineBreak.Heading)

/**
 * The status line and the note, one TalkBack stop, then the pause button:
 * beside them, or under them when [narrow].
 */
@Composable
private fun Caption(
    showing: PreviewBeat,
    still: Boolean,
    reducedMotion: Boolean,
    clock: PreviewClock,
    paused: Boolean,
    narrow: Boolean,
    onPausedChange: (Boolean) -> Unit,
) {
    val words: @Composable (Modifier) -> Unit = { wordsModifier ->
        Column(wordsModifier.semantics(mergeDescendants = true) { }) {
            StatusLine(
                status = showing.status,
                pendingKey = if (still) null else showing.pendingKey,
                live = !still,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = stringResource(R.string.preview_note),
                style = PreviewNoteStyle,
                color = OnHoldColors.Text3,
            )
        }
    }
    val control: @Composable () -> Unit = {
        PreviewControl(
            resting = clock.resting,
            paused = paused,
            onClick = {
                when {
                    clock.resting -> {
                        clock.set(PreviewPlayback.replay())
                        onPausedChange(false)
                    }
                    else -> onPausedChange(!paused)
                }
            },
        )
    }
    if (narrow) {
        Column {
            words(Modifier.fillMaxWidth())
            if (!reducedMotion) {
                Spacer(Modifier.height(8.dp))
                control()
            }
        }
    } else {
        Row(verticalAlignment = Alignment.CenterVertically) {
            words(Modifier.weight(1f))
            if (!reducedMotion) {
                Spacer(Modifier.width(8.dp))
                control()
            }
        }
    }
}

/** A small light in the moment's signal colour, then the web's status words. */
@Composable
private fun StatusLine(status: CallStatus, pendingKey: String?, live: Boolean) {
    val signals = OnHoldTheme.signals
    val light = when (status) {
        CallStatus.InMenu, CallStatus.OnHold -> signals.amber
        CallStatus.PersonAnswered, CallStatus.Joined -> signals.green
        else -> OnHoldColors.Text3
    }
    // Only a live person-answered moment glows; the resting map doesn't.
    val glow = if (live && status == CallStatus.PersonAnswered) signals.greenGlow else Color.Transparent
    val style = MaterialTheme.typography.titleSmall
    // The light sits on the first line, so it stays put when the words wrap.
    // The type scale sets line heights in em.
    val firstLine = with(LocalDensity.current) { (style.fontSize.value * style.lineHeight.value).sp.toDp() }
    Row(verticalAlignment = Alignment.Top) {
        Box(
            Modifier
                .padding(top = ((firstLine - 9.dp) / 2).coerceAtLeast(0.dp))
                .size(9.dp)
                .drawBehind {
                    if (glow.alpha > 0f) {
                        drawCircle(
                            Brush.radialGradient(listOf(glow, Color.Transparent), center, radius = size.minDimension * 1.6f),
                            radius = size.minDimension * 1.6f,
                        )
                    }
                    drawCircle(light)
                },
        )
        Spacer(Modifier.width(8.dp))
        Text(
            text = if (pendingKey != null) {
                stringResource(R.string.status_pressed_key, pendingKey)
            } else {
                stringResource(statusTextRes(status))
            },
            style = style,
            color = OnHoldColors.Text,
        )
    }
}

/** Pause and resume while playing; play again once resting. */
@Composable
private fun PreviewControl(resting: Boolean, paused: Boolean, onClick: () -> Unit) {
    val (icon, label) = when {
        resting -> PreviewIcons.Replay to stringResource(R.string.preview_replay)
        paused -> PreviewIcons.Play to stringResource(R.string.preview_play)
        else -> PreviewIcons.Pause to stringResource(R.string.preview_pause)
    }
    OutlinedIconButton(
        onClick = onClick,
        modifier = Modifier.size(48.dp),
        shape = CircleShape,
        border = BorderStroke(1.5.dp, OnHoldColors.Line3),
        colors = IconButtonDefaults.outlinedIconButtonColors(
            containerColor = OnHoldColors.Panel,
            contentColor = OnHoldColors.Text2,
        ),
    ) {
        Icon(icon, contentDescription = label, modifier = Modifier.size(20.dp))
    }
}

@Preview(name = "Map preview, phone", widthDp = 360, heightDp = 440, showBackground = true, backgroundColor = 0xFF1C1E21)
@Composable
private fun MapPreviewPhonePreview() {
    OnHoldTheme {
        Box(Modifier.fillMaxSize().benchGrid()) {
            MapPreview(
                script = rememberPreviewScript(),
                modifier = Modifier.fillMaxSize().padding(16.dp),
            )
        }
    }
}

@Preview(name = "Map preview, reduced motion", widthDp = 360, heightDp = 440, showBackground = true, backgroundColor = 0xFF1C1E21)
@Composable
private fun MapPreviewStillPreview() {
    OnHoldTheme {
        Box(Modifier.fillMaxSize().benchGrid()) {
            MapPreview(
                script = rememberPreviewScript(),
                modifier = Modifier.fillMaxSize().padding(16.dp),
                reducedMotion = true,
            )
        }
    }
}
