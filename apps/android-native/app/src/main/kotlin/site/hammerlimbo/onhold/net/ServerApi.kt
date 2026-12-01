// The live server's HTTP API, as the web app's account.ts and live-source.ts
// use it: sign-in by texted code, the account, the company list and starting a
// call. Every request carries the app's Origin (the server refuses a POST from
// any other), and the cookies live in CookieStore. No request body, response
// body, phone number, code or cookie is ever logged.
package site.hammerlimbo.onhold.net

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/** The live server, which places real calls. */
const val LIVE_SERVER = "https://call.hammerlimbo.site"

/** How the user joins a real call. Android rings the user's phone. */
enum class JoinBy(val wire: String) { Phone("phone"), Browser("browser") }

/** The signed-in account as the server shows it: the number already masked. */
data class Account(val maskedPhone: String, val joinBy: JoinBy, val reviewer: Boolean)

/** A company On Hold may call: its name and id, never its number. */
data class Company(val id: String, val name: String, val fictional: Boolean, val signInRequired: Boolean)

/** Why a code wasn't sent or a sign-in failed, as the server names it. */
enum class SignInProblem(val text: String) {
    NotANumber("Type your mobile number. Include the country code if it isn’t a US or Canadian number."),
    UnsupportedCountry("Sign-in takes US, Canadian and Indian mobile numbers."),
    RateLimit("Too many codes asked for. Try again in a few minutes."),
    Refused("The text couldn’t be sent to that number. Check it and try again."),
    Unavailable("Sign-in isn’t available right now. The sample call still works without it."),
    WrongCode("That code didn’t match. Check the text, or ask for a new code."),
    Offline("You’re offline. Check your connection and try again."),
}

/** A start request: a company or a typed number, the reason, and an optional account number. */
data class StartRequest(
    val companyId: String?,
    val number: String?,
    val reason: String,
    /** Held in memory only for this request (safety.md). */
    val accountNumber: String?,
)

sealed interface StartResult {
    data class Started(val callId: String) : StartResult

    /** A cap or a limit; [resetsAt] is epoch milliseconds or null. */
    data class Capped(val cap: String, val resetsAt: Long?) : StartResult

    /** A typed number the dial rules refuse. */
    data class NumberRefused(val rule: String) : StartResult

    data object SignInRequired : StartResult

    /** A field the server refused, or another plain refusal. */
    data class Refused(val error: String, val field: String?) : StartResult

    data object Offline : StartResult
}

class ServerApi(
    private val client: OkHttpClient,
    base: String = LIVE_SERVER,
) {
    private val base: HttpUrl = base.toHttpUrl()
    private val origin: String = base.trimEnd('/')
    private val json = Json { ignoreUnknownKeys = true }
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    /** Texts a sign-in code; null when sent, else why not. */
    suspend fun sendCode(phone: String): SignInProblem? {
        val reply = post("api/auth/code", buildJsonObject { put("phone", phone) }) ?: return SignInProblem.Offline
        if (reply.code == 202) return null
        return when (reply.field("error")) {
            "not_a_number", "invalid_request" -> SignInProblem.NotANumber
            "unsupported_country" -> SignInProblem.UnsupportedCountry
            "rate_limit" -> SignInProblem.RateLimit
            "refused" -> SignInProblem.Refused
            else -> SignInProblem.Unavailable
        }
    }

    /** Signs in with the code: the account, or why not. */
    suspend fun verify(phone: String, code: String): Pair<Account?, SignInProblem?> {
        val reply = post("api/auth/verify", buildJsonObject { put("phone", phone); put("code", code) })
            ?: return null to SignInProblem.Offline
        if (reply.code == 200) return reply.account() to null
        return null to when (reply.code) {
            401 -> SignInProblem.WrongCode
            429 -> SignInProblem.RateLimit
            else -> SignInProblem.Unavailable
        }
    }

    /** The signed-in account, or null when signed out. Throws [IOException] offline. */
    suspend fun me(): Account? {
        val reply = get("api/me") ?: throw IOException("offline")
        if (reply.code != 200) return null
        return if (reply.body["signedIn"]?.jsonPrimitive?.booleanOrNull == true) reply.account() else null
    }

    /** Chooses how the user joins real calls; the account after, or null. */
    suspend fun setJoinBy(joinBy: JoinBy): Account? {
        val reply = post("api/me", buildJsonObject { put("joinBy", joinBy.wire) }) ?: return null
        return if (reply.code == 200) reply.account() else null
    }

    suspend fun signOut() {
        post("api/auth/sign-out", JsonObject(emptyMap()))
    }

    /** The companies On Hold may call. Throws [IOException] offline. */
    suspend fun companies(): List<Company> {
        val reply = get("api/companies") ?: throw IOException("offline")
        val list = reply.body["companies"]?.jsonArray ?: return emptyList()
        return list.mapNotNull { item ->
            val o = item as? JsonObject ?: return@mapNotNull null
            val id = o["id"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
            val name = o["name"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
            Company(
                id = id,
                name = name,
                fictional = o["fictional"]?.jsonPrimitive?.booleanOrNull == true,
                signInRequired = o["signInRequired"]?.jsonPrimitive?.booleanOrNull == true,
            )
        }
    }

    suspend fun startCall(request: StartRequest): StartResult {
        val body = buildJsonObject {
            if (request.number != null) put("number", request.number) else put("companyId", request.companyId ?: "")
            put("reason", request.reason)
            request.accountNumber?.let { put("accountNumber", it) }
        }
        val reply = post("api/calls", body) ?: return StartResult.Offline
        if (reply.code == 201) {
            val id = reply.field("callId") ?: return StartResult.Refused("no_call_id", null)
            return StartResult.Started(id)
        }
        reply.body["refusal"]?.jsonObject?.let { refusal ->
            val cap = refusal["cap"]?.jsonPrimitive?.contentOrNull ?: "unknown"
            return StartResult.Capped(cap, refusal["resetsAt"]?.jsonPrimitive?.longOrNull)
        }
        reply.field("dialRule")?.let { return StartResult.NumberRefused(it) }
        val error = reply.field("error") ?: "unknown"
        if (error == "sign_in_required") return StartResult.SignInRequired
        return StartResult.Refused(error, reply.field("field"))
    }

    private data class Reply(val code: Int, val body: JsonObject) {
        fun field(name: String): String? = body[name]?.jsonPrimitive?.contentOrNull
    }

    private fun Reply.account(): Account? {
        val account = body["account"] as? JsonObject ?: return null
        val phone = account["phone"]?.jsonPrimitive?.contentOrNull ?: return null
        val joinBy = if (account["joinBy"]?.jsonPrimitive?.contentOrNull == "phone") JoinBy.Phone else JoinBy.Browser
        return Account(phone, joinBy, account["reviewer"]?.jsonPrimitive?.booleanOrNull == true)
    }

    private suspend fun get(path: String): Reply? = send(Request.Builder().url(base.resolve(path)!!).get())

    private suspend fun post(path: String, body: JsonObject): Reply? =
        send(Request.Builder().url(base.resolve(path)!!).post(body.toString().toRequestBody(jsonType)))

    private suspend fun send(builder: Request.Builder): Reply? = withContext(Dispatchers.IO) {
        val request = builder.header("Origin", origin).header("Accept", "application/json").build()
        try {
            client.newCall(request).execute().use { response ->
                val text = response.body?.string().orEmpty()
                val parsed = runCatching { json.parseToJsonElement(text).jsonObject }.getOrDefault(JsonObject(emptyMap()))
                Reply(response.code, parsed)
            }
        } catch (_: IOException) {
            null
        }
    }

    companion object {
        /** The app's one client: the cookie jar, sensible timeouts, and the App_Socket's pings. */
        fun client(cookies: CookieStore): OkHttpClient = OkHttpClient.Builder()
            .cookieJar(cookies)
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .pingInterval(20, TimeUnit.SECONDS)
            .build()
    }
}
