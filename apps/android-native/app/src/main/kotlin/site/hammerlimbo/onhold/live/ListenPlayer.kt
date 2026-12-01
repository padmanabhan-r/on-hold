// Listen in's player: the call's 8 kHz μ-law, decoded and played as one
// continuous stream. Playback starts once half a second is buffered, so the
// 100 ms messages, which arrive unevenly, never leave a gap; after that each
// one is written straight on. One stream at the call's own rate, so the
// platform resamples it once and there are no clicks at message edges. The
// player only plays: the microphone is never opened.
package site.hammerlimbo.onhold.live

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import site.hammerlimbo.onhold.core.ListenChunk
import site.hammerlimbo.onhold.core.Mulaw

/** Where decoded samples go: an AudioTrack in the app, a list in tests. */
interface PcmSink {
    fun play()

    /** Writes without blocking; returns how many samples were taken. */
    fun write(samples: ShortArray): Int

    fun release()
}

class ListenPlayer(private val newSink: () -> PcmSink) {
    private var sink: PcmSink? = null
    private val waiting = ArrayList<ShortArray>()
    private var buffered = 0

    /** Whether playback has started (half a second was buffered). */
    val playing: Boolean get() = sink != null

    fun add(mulaw: ByteArray) {
        val samples = Mulaw.decode(mulaw)
        val open = sink
        if (open != null) {
            // Live audio: if the track is full, the rest is dropped rather than letting the delay grow.
            open.write(samples)
            return
        }
        waiting += samples
        buffered += samples.size
        if (buffered >= START_SAMPLES) {
            val started = newSink()
            sink = started
            for (chunk in waiting) started.write(chunk)
            waiting.clear()
            buffered = 0
            started.play()
        }
    }

    fun stop() {
        sink?.release()
        sink = null
        waiting.clear()
        buffered = 0
    }

    companion object {
        /** Half a second at 8 kHz. */
        const val START_SAMPLES = Mulaw.SAMPLE_RATE / 2

        /** The app's sink: a streaming AudioTrack at 8 kHz, mono, 16-bit, a second deep. */
        fun audioTrack(): PcmSink {
            val format = AudioFormat.Builder()
                .setSampleRate(Mulaw.SAMPLE_RATE)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build()
            val min = AudioTrack.getMinBufferSize(Mulaw.SAMPLE_RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build(),
                )
                .setAudioFormat(format)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .setBufferSizeInBytes(maxOf(min, Mulaw.SAMPLE_RATE * 2))
                .build()
            return object : PcmSink {
                override fun play() = track.play()

                override fun write(samples: ShortArray): Int =
                    track.write(samples, 0, samples.size, AudioTrack.WRITE_NON_BLOCKING).coerceAtLeast(0)

                override fun release() {
                    runCatching { track.stop() }
                    track.release()
                }
            }
        }
    }
}

/**
 * Plays Listen in while it is on: the audio from the moment it is turned on,
 * and the track released the moment it is turned off (or the user joins,
 * which turns it off).
 */
fun CoroutineScope.playListenIn(listening: StateFlow<Boolean>, audio: Flow<ListenChunk>, player: ListenPlayer): Job = launch {
    listening.collectLatest { on ->
        if (!on) return@collectLatest
        try {
            audio.collect { player.add(it.mulaw) }
        } finally {
            player.stop()
        }
    }
}

/**
 * Who is talking, from each message's `speakers`: a side stays lit for a
 * moment after its last loud message, so the pills don't flicker between
 * words.
 */
class SpeakerLights(private val holdMs: Long = HOLD_MS) {
    private var assistantAt: Long? = null
    private var companyAt: Long? = null

    fun heard(assistant: Boolean?, company: Boolean?, now: Long) {
        if (assistant == true) assistantAt = now
        if (company == true) companyAt = now
    }

    fun assistant(now: Long): Boolean = assistantAt?.let { now - it < holdMs } ?: false

    fun company(now: Long): Boolean = companyAt?.let { now - it < holdMs } ?: false

    fun clear() {
        assistantAt = null
        companyAt = null
    }

    companion object {
        const val HOLD_MS = 400L
    }
}
