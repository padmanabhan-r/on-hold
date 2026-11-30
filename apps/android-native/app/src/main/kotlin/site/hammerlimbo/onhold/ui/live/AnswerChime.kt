// The sound when a person answers, made here, not recorded: the web's
// two-tone chime (AnswerAlert.tsx), 880 and 1320 Hz sines, four notes 180 ms
// apart, each rising in 20 ms and fading out by 160 ms. The samples are
// synthesised once and played through a static AudioTrack with notification
// attributes, so the system's notification volume and silent mode apply.
package site.hammerlimbo.onhold.ui.live

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalInspectionMode
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.roundToInt
import kotlin.math.sin

object ChimeSynth {
    const val SAMPLE_RATE = 22_050
    private val NOTES = doubleArrayOf(880.0, 1320.0, 880.0, 1320.0)
    private const val STEP_S = 0.18
    private const val NOTE_S = 0.17
    private const val ATTACK_S = 0.02
    private const val FADE_END_S = 0.16
    private const val PEAK = 0.18
    private const val FLOOR = 0.001

    /** The chime as 16-bit mono PCM at [sampleRate]. */
    fun samples(sampleRate: Int = SAMPLE_RATE): ShortArray {
        val total = ((STEP_S * (NOTES.size - 1) + NOTE_S) * sampleRate).roundToInt()
        val out = DoubleArray(total)
        for ((i, frequency) in NOTES.withIndex()) {
            val start = (i * STEP_S * sampleRate).roundToInt()
            val length = (NOTE_S * sampleRate).roundToInt()
            for (n in 0 until length) {
                val index = start + n
                if (index >= total) break
                val t = n.toDouble() / sampleRate
                out[index] += envelope(t) * sin(2 * PI * frequency * t)
            }
        }
        return ShortArray(total) { (out[it].coerceIn(-1.0, 1.0) * Short.MAX_VALUE).roundToInt().toShort() }
    }

    /** Web Audio's linear ramp to [PEAK], then its exponential ramp to [FLOOR]. */
    private fun envelope(t: Double): Double = when {
        t < ATTACK_S -> PEAK * t / ATTACK_S
        t < FADE_END_S -> PEAK * exp(ln(FLOOR / PEAK) * (t - ATTACK_S) / (FADE_END_S - ATTACK_S))
        else -> FLOOR
    }
}

/** Plays the chime. Safe to call often; a failure to play leaves the visual alert. */
class AnswerChime {
    private var track: AudioTrack? = null

    fun play() {
        try {
            val current = track ?: build().also { track = it }
            if (current.playState == AudioTrack.PLAYSTATE_PLAYING) current.stop()
            current.reloadStaticData()
            current.play()
        } catch (_: RuntimeException) {
            // No audio device, or the track was released: the green moment and haptic still show.
        }
    }

    fun release() {
        track?.release()
        track = null
    }

    private fun build(): AudioTrack {
        val pcm = ChimeSynth.samples()
        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build(),
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(ChimeSynth.SAMPLE_RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build(),
            )
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(pcm.size * 2)
            .build()
        track.write(pcm, 0, pcm.size)
        return track
    }
}

/** A chime for this screen, released when the screen goes. Silent in Android Studio's preview. */
@Composable
fun rememberAnswerChime(): AnswerChime? {
    if (LocalInspectionMode.current) return null
    val chime = remember { AnswerChime() }
    DisposableEffect(chime) { onDispose { chime.release() } }
    return chime
}
