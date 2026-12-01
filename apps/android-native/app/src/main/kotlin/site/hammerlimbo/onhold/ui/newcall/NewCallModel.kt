// The Call tab's real-call flow, as the web's New call page: sign in with a
// texted code, then choose a company (or type its number), say what the call
// is about, optionally add the account number, and call. The account number
// lives only in this form until the start request (safety.md). Plain Kotlin
// over the server API, so tests drive it with a fake server.
package site.hammerlimbo.onhold.ui.newcall

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import site.hammerlimbo.onhold.core.AccountNumber
import site.hammerlimbo.onhold.core.AccountNumberCheck
import site.hammerlimbo.onhold.core.StartTexts
import site.hammerlimbo.onhold.net.Account
import site.hammerlimbo.onhold.net.Company
import site.hammerlimbo.onhold.net.JoinBy
import site.hammerlimbo.onhold.net.ServerApi
import site.hammerlimbo.onhold.net.StartRequest
import site.hammerlimbo.onhold.net.StartResult
import java.io.IOException

sealed interface SignIn {
    data object Loading : SignIn

    data object SignedOut : SignIn

    /** A code was texted to [phone] (as typed; never shown back in full). */
    data class CodeSent(val phone: String) : SignIn

    data class SignedIn(val account: Account) : SignIn

    data object Offline : SignIn
}

/** The form as typed. [companyId] or [number], never both. */
data class CallForm(
    val companyId: String? = null,
    val typingNumber: Boolean = false,
    val number: String = "",
    val reason: String = "",
    val accountNumber: String = "",
)

/** What's wrong with the form, field by field; all null when it can be sent. */
data class FormProblems(
    val company: String? = null,
    val reason: String? = null,
    val accountNumber: String? = null,
    /** A refusal from the server that belongs to no single field. */
    val call: String? = null,
) {
    val none: Boolean get() = company == null && reason == null && accountNumber == null && call == null
}

const val REASON_MAX = 200

class NewCallModel(
    private val api: ServerApi,
    private val scope: CoroutineScope,
    /** Starts the call and follows it; the app's LiveCallSession.start. */
    private val startCall: suspend (StartRequest, String) -> StartResult,
) {
    private val _signIn = MutableStateFlow<SignIn>(SignIn.Loading)
    val signIn: StateFlow<SignIn> = _signIn.asStateFlow()

    private val _companies = MutableStateFlow<List<Company>>(emptyList())
    /** Real companies, alphabetical, for the dropdown. */
    val companies: StateFlow<List<Company>> = _companies.asStateFlow()

    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()

    private val _signInProblem = MutableStateFlow<String?>(null)
    val signInProblem: StateFlow<String?> = _signInProblem.asStateFlow()

    /** Sets the shown step and companies directly: the store screenshots and the screen tests. */
    internal fun show(signIn: SignIn, companies: List<Company>) {
        _signIn.value = signIn
        _companies.value = companies.sortedBy { it.name.lowercase() }
    }

    /** Whether [refresh] reads the server when the screen opens (off for screenshots). */
    internal var readsServer = true

    /** Reads the account and the companies. */
    fun refresh() {
        if (!readsServer) return
        scope.launch {
            try {
                val account = api.me()
                _signIn.value = if (account == null) SignIn.SignedOut else SignIn.SignedIn(account)
                _companies.value = api.companies().filter { !it.fictional && it.signInRequired }.sortedBy { it.name.lowercase() }
            } catch (_: IOException) {
                _signIn.value = SignIn.Offline
            }
        }
    }

    fun sendCode(phone: String) {
        if (phone.isBlank()) {
            _signInProblem.value = "Type your mobile number."
            return
        }
        scope.launch {
            _busy.value = true
            val problem = api.sendCode(phone.trim())
            _busy.value = false
            _signInProblem.value = problem?.text
            if (problem == null) _signIn.value = SignIn.CodeSent(phone.trim())
        }
    }

    fun verify(code: String) {
        val sent = _signIn.value as? SignIn.CodeSent ?: return
        if (code.isBlank()) {
            _signInProblem.value = "Type the code from the text."
            return
        }
        scope.launch {
            _busy.value = true
            val (account, problem) = api.verify(sent.phone, code.trim())
            _busy.value = false
            _signInProblem.value = problem?.text
            if (account != null) {
                _signIn.value = SignIn.SignedIn(account)
                if (_companies.value.isEmpty()) refresh()
            }
        }
    }

    fun changeNumber() {
        _signInProblem.value = null
        _signIn.value = SignIn.SignedOut
    }

    fun signOut() {
        scope.launch {
            api.signOut()
            _signInProblem.value = null
            _signIn.value = SignIn.SignedOut
        }
    }

    /** The form's problems, before anything is sent. */
    fun check(form: CallForm): FormProblems {
        val company = when {
            form.typingNumber && form.number.isBlank() -> "Type the company’s customer-service number."
            !form.typingNumber && form.companyId == null -> "Choose a company, or type their number."
            else -> null
        }
        val trimmed = form.reason.trim()
        val reason = when {
            trimmed.isEmpty() -> "Say in a few words what the call is about."
            trimmed.codePointCount(0, trimmed.length) > REASON_MAX -> "Keep it to $REASON_MAX characters."
            else -> null
        }
        val account = form.accountNumber.takeIf { it.isNotBlank() }?.let {
            (AccountNumber.check(it) as? AccountNumberCheck.Refused)?.problem?.text
        }
        return FormProblems(company, reason, account)
    }

    /** Checks, makes sure the phone is the way to join, then starts the call. Problems come back field by field. */
    suspend fun call(form: CallForm): FormProblems {
        val problems = check(form)
        if (!problems.none) return problems
        val signedIn = _signIn.value as? SignIn.SignedIn ?: return FormProblems(call = "Sign in first: real calls need it.")
        _busy.value = true
        try {
            if (signedIn.account.joinBy != JoinBy.Phone) {
                api.setJoinBy(JoinBy.Phone)?.let { _signIn.value = SignIn.SignedIn(it) }
            }
            val name = if (form.typingNumber) "the company" else _companies.value.firstOrNull { it.id == form.companyId }?.name ?: "the company"
            val request = StartRequest(
                companyId = form.companyId.takeIf { !form.typingNumber },
                number = form.number.trim().takeIf { form.typingNumber },
                reason = form.reason.trim(),
                accountNumber = form.accountNumber.trim().takeIf { it.isNotEmpty() },
            )
            return when (val result = startCall(request, name)) {
                is StartResult.Started -> FormProblems()
                is StartResult.Capped -> FormProblems(call = StartTexts.cap(result.cap, result.resetsAt))
                is StartResult.NumberRefused -> FormProblems(company = StartTexts.dialRule(result.rule))
                StartResult.SignInRequired -> {
                    _signIn.value = SignIn.SignedOut
                    FormProblems(call = "Sign in again: your session ended.")
                }
                is StartResult.Refused -> when (result.field) {
                    "reason" -> FormProblems(reason = "Say in a few words what the call is about.")
                    "accountNumber" -> FormProblems(accountNumber = "That account number can’t be used.")
                    "number", "companyId" -> FormProblems(company = "Choose a company, or type their number.")
                    else -> FormProblems(call = "The call couldn’t start. Try again.")
                }
                StartResult.Offline -> FormProblems(call = "You’re offline. Check your connection and try again.")
            }
        } finally {
            _busy.value = false
        }
    }
}
