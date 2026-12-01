// G.711 μ-law to 16-bit linear PCM, the same formula as the protocol's
// listen.ts (mulawToPcm16), for Listen in's 8 kHz audio.
package site.hammerlimbo.onhold.core

object Mulaw {
    const val SAMPLE_RATE = 8_000

    /** One μ-law byte to one PCM sample (ITU-T G.711). */
    fun toPcm16(byte: Int): Short {
        val u = byte.inv() and 0xff
        val exponent = (u shr 4) and 0x07
        val mantissa = u and 0x0f
        val magnitude = (((mantissa shl 3) + 0x84) shl exponent) - 0x84
        return (if (u and 0x80 != 0) -magnitude else magnitude).toShort()
    }

    private val TABLE = ShortArray(256) { toPcm16(it) }

    fun decode(bytes: ByteArray): ShortArray = ShortArray(bytes.size) { TABLE[bytes[it].toInt() and 0xff] }
}
