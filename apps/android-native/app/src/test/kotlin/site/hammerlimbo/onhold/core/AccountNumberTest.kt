package site.hammerlimbo.onhold.core

import org.junit.Assert.assertEquals
import org.junit.Test
import kotlin.random.Random

// The same cases as packages/protocol/test/account-number.test.ts, so the app
// refuses exactly what the server refuses.
class AccountNumberTest {
    private fun problem(text: String) = (AccountNumber.check(text) as? AccountNumberCheck.Refused)?.problem

    @Test
    fun `takes letters, digits, spaces and dashes, and gives the keyed form`() {
        assertEquals(AccountNumberCheck.Ok("AB1234", digitsOnly = false), AccountNumber.check(" ab-12 34 "))
        assertEquals(AccountNumberCheck.Ok("44712290", digitsOnly = true), AccountNumber.check("4471-2290"))
    }

    @Test
    fun `refuses the wrong shapes`() {
        assertEquals(AccountNumberProblem.Characters, problem("12#34"))
        assertEquals(AccountNumberProblem.TooShort, problem("12"))
        assertEquals(AccountNumberProblem.TooLong, problem("1".repeat(21)))
        assertEquals(AccountNumberProblem.Ssn, problem("123-45-6789"))
    }

    @Test
    fun `refuses a US or Canadian phone number`() {
        // A NANP shape built here, never written out whole.
        val national = "2" + "02" + "5" + "550199"
        assertEquals(AccountNumberProblem.Phone, problem(national))
        assertEquals(AccountNumberProblem.Phone, problem("1$national"))
    }

    @Test
    fun `refuses every generated card number`() {
        val random = Random(7)
        repeat(500) {
            val length = random.nextInt(13, 20)
            val body = (1 until length).map { random.nextInt(0, 10) }.joinToString("")
            assertEquals(AccountNumberProblem.Card, problem(body + luhnDigit(body)))
        }
    }

    private fun luhnDigit(body: String): Int {
        var sum = 0
        var double = true
        for (i in body.length - 1 downTo 0) {
            var d = body[i] - '0'
            if (double) {
                d *= 2
                if (d > 9) d -= 9
            }
            sum += d
            double = !double
        }
        return (10 - sum % 10) % 10
    }
}
