// One plain line for every refusal a start request can meet, in the same words
// as packages/protocol/src/start.ts (startRefusalText) and dial.ts
// (DIAL_RULE_TEXT), so the web and the app say the same thing.
package site.hammerlimbo.onhold.core

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

object StartTexts {
    /** [resetsAt] epoch ms, formatted in the phone's time zone; null when the cap lifts on its own. */
    fun cap(cap: String, resetsAt: Long?, zone: ZoneId = ZoneId.systemDefault()): String {
        val at = resetsAt?.let { DateTimeFormatter.ofPattern("h:mm a", Locale.US).withZone(zone).format(Instant.ofEpochMilli(it)) }
        val reset = at ?: "midnight UTC"
        return when (cap) {
            "one_call_per_user" -> "You already have a call under way. End it, or wait for it to finish, to start another."
            "calls_per_user_per_day" -> "You've used today's demo calls. They reset at $reset."
            "calls_per_ip_per_day" -> "Today's calls from this network are used up. They reset at $reset."
            "company_concurrency" -> "This company already has as many calls from On Hold as it takes at once. Try again when one ends."
            "service_minutes_per_day" -> "On Hold has used all of today's call minutes. They reset at $reset."
            "daily_cost_limit" -> "On Hold has reached today's spending limit for calls. Calls start again at $reset."
            "free_call_used" -> "You've used your free call to a real helpline."
            "rate_limit" -> if (at == null) "Too many tries in a short time. Try again in a minute." else "Too many tries in a short time. Try again after $at."
            "off_switch" -> "On Hold has paused new calls for now. Try again later."
            else -> "The call couldn't start. Try again."
        }
    }

    fun dialRule(rule: String): String = when (rule) {
        "not_a_number" -> "That isn’t a phone number. Type a 10-digit US or Canadian number."
        "outside_us_canada" -> "On Hold calls customer-service lines in the US and Canada only."
        "emergency_or_n11" -> "On Hold never calls emergency or three-digit service numbers. For an emergency, dial 911 yourself."
        "premium" -> "On Hold never calls premium-rate numbers."
        "special_use" -> "That number isn’t a customer-service line, so On Hold won’t call it."
        "not_toll_free" -> "Type a toll-free customer-service number (800, 833, 844, 855, 866, 877 or 888), or pick a company."
        "tax_benefits_bank" -> "On Hold doesn’t call tax, benefits or bank lines."
        else -> "That number isn’t on On Hold’s list of customer-service lines yet."
    }
}
