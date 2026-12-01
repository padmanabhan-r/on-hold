// The optional account or reference number beside the reason (safety.md, "The
// account or reference number"): a port of packages/protocol/src/account-number.ts,
// so the form refuses exactly what the server would. On Hold keys or says it
// only when the company's menu asks for that number, on that call only; the
// app holds it in memory until the start request and never stores or logs it.
package site.hammerlimbo.onhold.core

const val ACCOUNT_NUMBER_MIN = 4
const val ACCOUNT_NUMBER_MAX = 20
const val ACCOUNT_NUMBER_MAX_CHARS = 40

enum class AccountNumberProblem(val text: String) {
    Characters("Use only letters, numbers, spaces and dashes."),
    TooShort("That's too short for an account number: use at least $ACCOUNT_NUMBER_MIN letters or numbers."),
    TooLong("That's too long for an account number: use at most $ACCOUNT_NUMBER_MAX letters or numbers."),
    Card("That looks like a card number. On Hold never gives a card number, so leave it out."),
    Phone("That looks like a phone number. Type your account or reference number, or leave this empty."),
    Ssn("That looks like a Social Security number. On Hold never gives one, so leave it out."),
}

sealed interface AccountNumberCheck {
    /** [value] is the text without spaces and dashes, letters upper-cased: what is keyed or said. */
    data class Ok(val value: String, val digitsOnly: Boolean) : AccountNumberCheck

    data class Refused(val problem: AccountNumberProblem) : AccountNumberCheck
}

object AccountNumber {
    private val allowed = Regex("^[A-Za-z0-9 -]*$")
    private val ssn = Regex("^\\d{3}-\\d{2}-\\d{4}$")
    private val digits = Regex("^\\d+$")
    private val nanp = Regex("^[2-9]\\d{2}[2-9]\\d{6}$")

    fun check(text: String): AccountNumberCheck {
        val trimmed = text.trim()
        if (trimmed.length > ACCOUNT_NUMBER_MAX_CHARS) return AccountNumberCheck.Refused(AccountNumberProblem.TooLong)
        if (!allowed.matches(trimmed)) return AccountNumberCheck.Refused(AccountNumberProblem.Characters)
        if (ssn.matches(trimmed)) return AccountNumberCheck.Refused(AccountNumberProblem.Ssn)
        val value = trimmed.replace(Regex("[\\s-]"), "").uppercase()
        if (value.length < ACCOUNT_NUMBER_MIN) return AccountNumberCheck.Refused(AccountNumberProblem.TooShort)
        if (value.length > ACCOUNT_NUMBER_MAX) return AccountNumberCheck.Refused(AccountNumberProblem.TooLong)
        val digitsOnly = digits.matches(value)
        if (digitsOnly && value.length in 13..19 && luhnValid(value)) return AccountNumberCheck.Refused(AccountNumberProblem.Card)
        if (digitsOnly && looksLikePhone(value)) return AccountNumberCheck.Refused(AccountNumberProblem.Phone)
        return AccountNumberCheck.Ok(value, digitsOnly)
    }

    private fun luhnValid(number: String): Boolean {
        var sum = 0
        var double = false
        for (i in number.length - 1 downTo 0) {
            var d = number[i] - '0'
            if (double) {
                d *= 2
                if (d > 9) d -= 9
            }
            sum += d
            double = !double
        }
        return sum % 10 == 0
    }

    private fun looksLikePhone(number: String): Boolean {
        val national = if (number.length == 11 && number.startsWith("1")) number.substring(1) else number
        return national.length == 10 && nanp.matches(national) && (number.length == 10 || number.length == 11)
    }
}
