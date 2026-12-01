// The Event_Parser for the App_Socket: the rules of packages/protocol/src/parse.ts
// (the type first, then callId, at and seq, then the type's own fields, then no
// extra key), so the app accepts exactly what the web app accepts. Unlike the
// bundled assets, a live event of an unknown type is skipped, not fatal: a
// newer server may add one before this app learns it.
package site.hammerlimbo.onhold.core

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull

/** A Call_Event from the server: its meta and its body; [at] is the server's clock. */
data class LiveEvent(val callId: String, val seq: Int, val at: Long, val body: CallEventBody)

/** 100 ms of the call's audio for Listen in, 8 kHz μ-law, and who made sound in it. */
data class ListenChunk(val callId: String, val seq: Int, val mulaw: ByteArray, val assistant: Boolean?, val company: Boolean?)

object LiveEvents {
    private val callId = Regex("^[a-z0-9-]{1,64}$")
    private val keys = Regex("^[0-9*#]+$")
    private val companyId = Regex("^[a-z][a-z0-9-]{0,63}$")
    private val meta = setOf("type", "callId", "at", "seq")

    private val bodyFields: Map<String, Set<String>> = mapOf(
        "call_started" to setOf("companyId", "goalLabel"),
        "call_answered" to emptySet(),
        "menu_heard" to setOf("text", "confidence"),
        "key_pressed" to setOf("keys", "reason"),
        "speech_said" to setOf("text"),
        "transcript_line" to setOf("text", "speaker"),
        "on_hold" to emptySet(),
        "person_detected" to setOf("confidence"),
        "join_window_opened" to setOf("seconds"),
        "user_joined" to emptySet(),
        "user_took_over" to emptySet(),
        "handed_back" to emptySet(),
        "call_ended" to setOf("status"),
        "summary" to setOf("text"),
    )

    /**
     * The seq of [obj] when it is an event of [id]'s call of a type this app
     * doesn't know (a newer server's), so it can be stepped over in order; else null.
     */
    fun unknownTypeAt(obj: JsonObject, id: String?): Int? {
        val type = obj.string("type") ?: return null
        if (type in bodyFields || type == "listen_audio") return null
        if (id == null || obj.string("callId") != id) return null
        return obj.long("seq")?.takeIf { it in 0..Int.MAX_VALUE.toLong() }?.toInt()
    }

    /** The event in [obj], or null when it isn't a valid Call_Event of a known type. */
    fun parse(obj: JsonObject): LiveEvent? {
        val type = obj.string("type") ?: return null
        val own = bodyFields[type] ?: return null
        if (obj.keys.any { it !in meta && it !in own }) return null
        val id = obj.string("callId")?.takeIf { callId.matches(it) } ?: return null
        val at = obj.long("at")?.takeIf { it >= 0 } ?: return null
        val seq = obj.long("seq")?.takeIf { it in 0..Int.MAX_VALUE.toLong() }?.toInt() ?: return null
        val body: CallEventBody = when (type) {
            "call_started" -> CallEventBody.CallStarted(
                obj.string("companyId")?.takeIf { companyId.matches(it) } ?: return null,
                obj.text("goalLabel") ?: return null,
            )
            "call_answered" -> CallEventBody.CallAnswered
            "menu_heard" -> CallEventBody.MenuHeard(obj.text("text") ?: return null, obj.confidence() ?: return null)
            "key_pressed" -> CallEventBody.KeyPressed(
                obj.string("keys")?.takeIf { keys.matches(it) } ?: return null,
                obj.text("reason") ?: return null,
            )
            "speech_said" -> CallEventBody.SpeechSaid(obj.text("text") ?: return null)
            "transcript_line" -> CallEventBody.TranscriptLineHeard(
                obj.text("text") ?: return null,
                when (obj.string("speaker")) {
                    "menu" -> Speaker.Menu
                    "assistant" -> Speaker.Assistant
                    "agent" -> Speaker.Agent
                    else -> return null
                },
            )
            "on_hold" -> CallEventBody.OnHold
            "person_detected" -> CallEventBody.PersonDetected(obj.confidence() ?: return null)
            "join_window_opened" -> CallEventBody.JoinWindowOpened(
                obj.long("seconds")?.takeIf { it in 1..300 }?.toInt() ?: return null,
            )
            "user_joined" -> CallEventBody.UserJoined
            "user_took_over" -> CallEventBody.UserTookOver
            "handed_back" -> CallEventBody.HandedBack
            "call_ended" -> CallEventBody.CallEnded(
                when (obj.string("status")) {
                    "ended" -> FinalCallStatus.Ended
                    "missed" -> FinalCallStatus.Missed
                    "cut_off" -> FinalCallStatus.CutOff
                    else -> return null
                },
            )
            "summary" -> CallEventBody.Summary(obj.text("text") ?: return null)
            else -> return null
        }
        return LiveEvent(id, seq, at, body)
    }

    /** A `listen_audio` message, or null. */
    fun listenChunk(obj: JsonObject): ListenChunk? {
        if (obj.string("type") != "listen_audio" || obj.string("format") != "mulaw_8000") return null
        val id = obj.string("callId")?.takeIf { callId.matches(it) } ?: return null
        val seq = obj.long("seq")?.toInt() ?: return null
        val payload = obj.string("payload") ?: return null
        val bytes = runCatching { java.util.Base64.getDecoder().decode(payload) }.getOrNull() ?: return null
        val speakers = obj["speakers"] as? JsonObject
        return ListenChunk(
            id,
            seq,
            bytes,
            (speakers?.get("assistant") as? JsonPrimitive)?.booleanOrNull,
            (speakers?.get("company") as? JsonPrimitive)?.booleanOrNull,
        )
    }

    private fun JsonObject.prim(name: String): JsonPrimitive? = this[name] as? JsonPrimitive

    private fun JsonObject.string(name: String): String? = prim(name)?.takeIf { it.isString }?.contentOrNull

    private fun JsonObject.text(name: String): String? = string(name)?.takeIf { it.isNotBlank() }

    private fun JsonObject.long(name: String): Long? = prim(name)?.takeIf { !it.isString }?.let { p ->
        p.longOrNull ?: p.doubleOrNull?.takeIf { it == Math.floor(it) && !it.isInfinite() }?.toLong()
    }

    private fun JsonObject.confidence(): Double? = prim("confidence")?.takeIf { !it.isString }?.doubleOrNull?.takeIf { it in 0.0..1.0 }
}
