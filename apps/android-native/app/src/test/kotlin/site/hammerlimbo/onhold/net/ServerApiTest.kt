package site.hammerlimbo.onhold.net

import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files

class ServerApiTest {
    private lateinit var server: MockWebServer
    private lateinit var cookies: CookieStore
    private lateinit var api: ServerApi

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        cookies = CookieStore(null)
        api = ServerApi(ServerApi.client(cookies), server.url("/").toString())
    }

    @After
    fun tearDown() = server.shutdown()

    private fun reply(code: Int, body: String, vararg headers: Pair<String, String>) {
        val response = MockResponse().setResponseCode(code).setBody(body).setHeader("Content-Type", "application/json")
        for ((name, value) in headers) response.addHeader(name, value)
        server.enqueue(response)
    }

    @Test
    fun `sends the app's origin on every request`() = runBlocking {
        reply(202, """{"ok":true}""")
        assertNull(api.sendCode("+1XXXXXXXXXX"))
        val request = server.takeRequest()
        assertEquals(server.url("/").toString().trimEnd('/'), request.getHeader("Origin"))
        assertEquals("/api/auth/code", request.path)
        assertTrue(request.body.readUtf8().contains("\"phone\""))
    }

    @Test
    fun `maps every code refusal to a plain problem`() = runBlocking {
        val cases = listOf(
            Triple(400, """{"ok":false,"error":"unsupported_country"}""", SignInProblem.UnsupportedCountry),
            Triple(400, """{"ok":false,"error":"not_a_number"}""", SignInProblem.NotANumber),
            Triple(429, """{"error":"rate_limit"}""", SignInProblem.RateLimit),
            Triple(502, """{"ok":false,"error":"refused"}""", SignInProblem.Refused),
            Triple(503, """{"ok":false,"error":"unavailable"}""", SignInProblem.Unavailable),
        )
        for ((code, body, expected) in cases) {
            reply(code, body)
            assertEquals(expected, api.sendCode("x"))
        }
    }

    @Test
    fun `keeps the session cookie from sign-in and sends it back`() = runBlocking {
        reply(200, """{"ok":true,"account":{"phone":"+•••34","joinBy":"browser","reviewer":false}}""", "Set-Cookie" to "onhold_session=abc; Path=/; Max-Age=3600; HttpOnly")
        val (account, problem) = api.verify("+1XXXXXXXXXX", "123456")
        assertNull(problem)
        assertEquals("+•••34", account?.maskedPhone)
        assertEquals(JoinBy.Browser, account?.joinBy)
        assertTrue(cookies.has("onhold_session"))
        server.takeRequest()
        reply(200, """{"signedIn":true,"account":{"phone":"+•••34","joinBy":"phone","reviewer":false}}""")
        assertEquals(JoinBy.Phone, api.me()?.joinBy)
        assertEquals("onhold_session=abc", server.takeRequest().getHeader("Cookie"))
    }

    @Test
    fun `reads a wrong code and a signed-out account`() = runBlocking {
        reply(401, """{"ok":false,"error":"wrong_code"}""")
        assertEquals(SignInProblem.WrongCode, api.verify("x", "000000").second)
        reply(200, """{"signedIn":false}""")
        assertNull(api.me())
    }

    @Test
    fun `lists companies without ever reading a number`() = runBlocking {
        reply(200, """{"companies":[{"id":"demo-helpline","name":"Cobweb Lane","fictional":true,"signInRequired":false},{"id":"apple-support","name":"Apple Support","fictional":false,"signInRequired":true}]}""")
        val companies = api.companies()
        assertEquals(listOf("demo-helpline", "apple-support"), companies.map { it.id })
        assertTrue(companies[1].signInRequired)
        assertFalse(companies[1].fictional)
    }

    @Test
    fun `reads every start outcome`() = runBlocking {
        reply(201, """{"ok":true,"callId":"abc-123"}""")
        assertEquals(StartResult.Started("abc-123"), api.startCall(StartRequest("apple-support", null, "A question", null)))
        assertTrue(server.takeRequest().body.readUtf8().contains("\"companyId\":\"apple-support\""))
        reply(429, """{"ok":false,"refusal":{"cap":"service_minutes_per_day","resetsAt":1796169600000}}""")
        assertEquals(StartResult.Capped("service_minutes_per_day", 1796169600000), api.startCall(StartRequest("a", null, "r", null)))
        reply(403, """{"ok":false,"dialRule":"not_toll_free"}""")
        assertEquals(StartResult.NumberRefused("not_toll_free"), api.startCall(StartRequest(null, "800", "r", null)))
        reply(401, """{"ok":false,"error":"sign_in_required"}""")
        assertEquals(StartResult.SignInRequired, api.startCall(StartRequest("a", null, "r", null)))
        reply(400, """{"error":"invalid_request","field":"reason"}""")
        assertEquals(StartResult.Refused("invalid_request", "reason"), api.startCall(StartRequest("a", null, "", null)))
    }

    @Test
    fun `sends a typed number and the account number only when given`() = runBlocking {
        reply(201, """{"ok":true,"callId":"c1"}""")
        api.startCall(StartRequest(null, "1-800-XXX-XXXX", "Help", "AB-1234"))
        val body = server.takeRequest().body.readUtf8()
        assertTrue(body.contains("\"number\""))
        assertTrue(body.contains("\"accountNumber\":\"AB-1234\""))
        assertFalse(body.contains("companyId"))
    }

    @Test
    fun `reads offline as offline`() = runBlocking {
        server.shutdown()
        assertEquals(SignInProblem.Offline, api.sendCode("x"))
        assertEquals(StartResult.Offline, api.startCall(StartRequest("a", null, "r", null)))
    }

    @Test
    fun `keeps cookies across a restart in its file and forgets them on clear`() {
        val dir = Files.createTempDirectory("cookies").toFile()
        val file = File(dir, "cookies.json")
        val url = server.url("/")
        val store = CookieStore(file)
        store.saveFromResponse(url, listOf(okhttp3.Cookie.parse(url, "onhold_anon=a1b2; Path=/; Max-Age=3600")!!))
        val reopened = CookieStore(file)
        assertTrue(reopened.has("onhold_anon"))
        assertEquals(1, reopened.loadForRequest(url).size)
        reopened.clear()
        assertFalse(CookieStore(file).has("onhold_anon"))
        dir.deleteRecursively()
    }
}
