package site.hammerlimbo.onhold.ui.newcall

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import site.hammerlimbo.onhold.net.Account
import site.hammerlimbo.onhold.net.Company
import site.hammerlimbo.onhold.net.CookieStore
import site.hammerlimbo.onhold.net.JoinBy
import site.hammerlimbo.onhold.net.ServerApi
import site.hammerlimbo.onhold.net.StartRequest
import site.hammerlimbo.onhold.net.StartResult
import site.hammerlimbo.onhold.ui.theme.OnHoldTheme

class NewCallModelTest {
    private lateinit var server: MockWebServer
    private lateinit var api: ServerApi

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        api = ServerApi(ServerApi.client(CookieStore(null)), server.url("/").toString())
    }

    @After
    fun tearDown() = server.shutdown()

    private fun reply(code: Int, body: String) =
        server.enqueue(MockResponse().setResponseCode(code).setBody(body).setHeader("Content-Type", "application/json"))

    private val signedIn = SignIn.SignedIn(Account("+•••34", JoinBy.Browser, reviewer = false))
    private val companies = listOf(Company("westjet", "WestJet", false, true), Company("apple-support", "Apple Support", false, true))

    @Test
    fun `checks the form field by field before anything is sent`() = runTest {
        val model = NewCallModel(api, this) { _, _ -> error("not sent") }
        val problems = model.check(CallForm(reason = " ", accountNumber = "123-45-6789"))
        assertNotNull(problems.company)
        assertNotNull(problems.reason)
        assertEquals("That looks like a Social Security number. On Hold never gives one, so leave it out.", problems.accountNumber)
        assertNotNull(model.check(CallForm(typingNumber = true, reason = "Help")).company)
        assertTrue(model.check(CallForm(companyId = "westjet", reason = "Baggage question")).none)
        assertNotNull(model.check(CallForm(companyId = "westjet", reason = "x".repeat(REASON_MAX + 1))).reason)
    }

    @Test
    fun `sets the phone as the way to join, then starts the call with what was typed`() = runTest {
        var started: StartRequest? = null
        val model = NewCallModel(api, this) { request, _ -> started = request; StartResult.Started("c1") }
        model.show(signedIn, companies)
        reply(200, """{"ok":true,"account":{"phone":"+•••34","joinBy":"phone","reviewer":false}}""")
        val problems = model.call(CallForm(companyId = "westjet", reason = " Baggage question ", accountNumber = " AB-1234 "))
        assertTrue(problems.none)
        assertTrue(server.takeRequest().body.readUtf8().contains("\"joinBy\":\"phone\""))
        assertEquals(StartRequest("westjet", null, "Baggage question", "AB-1234"), started)
        assertEquals(JoinBy.Phone, (model.signIn.value as SignIn.SignedIn).account.joinBy)
    }

    @Test
    fun `puts each refusal next to the field it concerns`() = runTest {
        val model = NewCallModel(api, this) { _, _ -> StartResult.NumberRefused("not_toll_free") }
        model.show(SignIn.SignedIn(Account("+•••34", JoinBy.Phone, false)), companies)
        val numberProblem = model.call(CallForm(typingNumber = true, number = "212", reason = "Help"))
        assertTrue(numberProblem.company!!.startsWith("Type a toll-free"))
        val capped = NewCallModel(api, this) { _, _ -> StartResult.Capped("one_call_per_user", null) }
        capped.show(SignIn.SignedIn(Account("+•••34", JoinBy.Phone, false)), companies)
        assertTrue(capped.call(CallForm(companyId = "westjet", reason = "Help")).call!!.startsWith("You already have a call"))
        assertNull(capped.call(CallForm(companyId = "westjet", reason = "Help")).company)
    }

    @Test
    fun `lists real companies alphabetically and never the fictional one`() = runTest {
        reply(200, """{"signedIn":false}""")
        reply(200, """{"companies":[{"id":"westjet","name":"WestJet","fictional":false,"signInRequired":true},{"id":"demo-helpline","name":"Cobweb Lane","fictional":true,"signInRequired":false},{"id":"apple-support","name":"Apple Support","fictional":false,"signInRequired":true}]}""")
        val model = NewCallModel(api, this) { _, _ -> StartResult.Offline }
        model.refresh()
        // The requests run on OkHttp's own threads: let each reply come back to the test's dispatcher.
        repeat(100) {
            testScheduler.advanceUntilIdle()
            if (model.companies.value.isEmpty()) Thread.sleep(20)
        }
        assertEquals(SignIn.SignedOut, model.signIn.value)
        assertEquals(listOf("Apple Support", "WestJet"), model.companies.value.map { it.name })
    }
}

@RunWith(RobolectricTestRunner::class)
class NewCallScreenTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    private fun model(step: SignIn): NewCallModel =
        NewCallModel(ServerApi(OkHttpClient()), TestScope()) { _, _ -> StartResult.Offline }.apply {
            readsServer = false
            show(step, listOf(Company("westjet", "WestJet", false, true), Company("apple-support", "Apple Support", false, true)))
        }

    @Test
    fun `the sticker starts the sample and never names judges`() {
        var sample = 0
        rule.setContent {
            OnHoldTheme { NewCallScreen(model(SignIn.SignedOut), wide = false, callLive = false, onSample = { sample++ }, onBackToCall = {}, onStarted = {}) }
        }
        rule.onNodeWithText("Try a sample call", substring = true).assertIsDisplayed()
        rule.onNodeWithTag("sample-sticker").performClick()
        assertEquals(1, sample)
        rule.onNodeWithText("judge", substring = true, ignoreCase = true).assertDoesNotExist()
        rule.onNodeWithTag("phone-field").assertIsDisplayed()
    }

    @Test
    fun `signed in, the companies are in a dropdown, alphabetical, with typing a number as its own option`() {
        rule.setContent {
            OnHoldTheme {
                NewCallScreen(model(SignIn.SignedIn(Account("+•••34", JoinBy.Phone, false))), wide = false, callLive = false, onSample = {}, onBackToCall = {}, onStarted = {})
            }
        }
        rule.onNodeWithTag("company-dropdown").assertIsDisplayed().performClick()
        rule.onNodeWithText("Apple Support").assertIsDisplayed()
        rule.onNodeWithText("WestJet").assertIsDisplayed()
        rule.onNodeWithText("Or type their customer-service number").assertExists()
    }

    @Test
    fun `while a call is live it offers the way back instead of the form`() {
        rule.setContent {
            OnHoldTheme { NewCallScreen(model(SignIn.SignedOut), wide = false, callLive = true, onSample = {}, onBackToCall = {}, onStarted = {}) }
        }
        rule.onNodeWithText("Back to your call").assertIsDisplayed()
        rule.onNodeWithTag("phone-field").assertDoesNotExist()
    }
}
