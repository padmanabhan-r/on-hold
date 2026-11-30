// Reads the key options a menu prompt offers ("For billing, press 2."): the
// same rules as parseMenuOptions in packages/protocol/src/menu-options.ts.
// Drawing only. The map uses it to place the options under their prompt and
// label the ones not taken, as apps/web/src/map/stubs.ts does; nothing read
// here is saved or changes the Map_View. It answers an empty list whenever it
// is not sure, so the map never draws a guess. Pure Kotlin.
package site.hammerlimbo.onhold.map

data class MenuOption(val key: String, val label: String)

object MenuOptions {
    private val KEY_WORDS = mapOf(
        "zero" to "0",
        "one" to "1",
        "two" to "2",
        "three" to "3",
        "four" to "4",
        "five" to "5",
        "six" to "6",
        "seven" to "7",
        "eight" to "8",
        "nine" to "9",
        "star" to "*",
        "asterisk" to "*",
        "hash" to "#",
        "pound" to "#",
    )

    private const val KEY = """((?:the\s+)?(?:\d|[a-z]+)(?:\s+(?:key|button))?)"""
    private val IGNORE_CASE = setOf(RegexOption.IGNORE_CASE)

    // "For X, press N" (also "To X" and "If X").
    private val LEAD_FORM = Regex("""^(?:for|to|if)\s+(.+?),?\s+(?:then\s+)?(?:please\s+)?press\s+$KEY$""", IGNORE_CASE)

    // "Press N for X" (also "to X").
    private val TRAIL_FORM = Regex("""^(?:please\s+)?press\s+$KEY\s+(?:for|to)\s+(.+)$""", IGNORE_CASE)
    private val BARE_PRESS = Regex("""\bpress\b""", IGNORE_CASE)
    private val CLAUSE_BREAK = Regex(""",?\s+(?:or|and)\s+(?=(?:for|to|if|press)\b)""", IGNORE_CASE)
    private val SENTENCE_BREAK = Regex("""(?<=[.!?])\s+""")
    private val SENTENCE_END = Regex("""[.!?]+$""")
    private val LEADING_JOIN = Regex("""^(?:or|and)\s+""", IGNORE_CASE)
    private val LABEL_END = Regex("""[\s.,;:!?]+$""")
    private val SPACES = Regex("""\s+""")
    private val RUN_TOGETHER = Regex("""\d|\bpress\b""", IGNORE_CASE)
    private val DIGIT = Regex("""^\d$""")

    /** The options [text] offers, in the order heard, or an empty list when unsure. */
    fun parse(text: String): List<MenuOption> {
        val found = mutableListOf<MenuOption>()
        for (sentence in text.split(SENTENCE_BREAK)) {
            val body = sentence.trim().replaceFirst(SENTENCE_END, "")
            if (!BARE_PRESS.containsMatchIn(body)) continue // an introduction, or a "say" option
            for (clause in body.split(CLAUSE_BREAK)) {
                val option = clauseOption(clause) ?: return emptyList()
                val same = found.firstOrNull { it.key == option.key }
                if (same == null) {
                    found += option
                } else if (same.label != option.label) {
                    return emptyList()
                }
            }
        }
        return found
    }

    private fun keyOf(raw: String): String? {
        val word = raw.lowercase()
            .replaceFirst(Regex("""^the\s+"""), "")
            .replaceFirst(Regex("""\s+(?:key|button)$"""), "")
        if (DIGIT.matches(word)) return word
        return KEY_WORDS[word]
    }

    private fun labelOf(raw: String): String? {
        val text = raw.trim().replaceFirst(LABEL_END, "").replace(SPACES, " ")
        // A label that holds a digit or "press" is two options run together.
        if (text.isEmpty() || RUN_TOGETHER.containsMatchIn(text)) return null
        return text.replaceFirstChar { it.uppercaseChar() }
    }

    private fun clauseOption(clause: String): MenuOption? {
        val text = clause.trim().replaceFirst(LEADING_JOIN, "")
        val lead = LEAD_FORM.find(text)
        val trail = TRAIL_FORM.find(text)
        val (keyText, labelText) = when {
            lead != null -> lead.groupValues[2] to lead.groupValues[1]
            trail != null -> trail.groupValues[1] to trail.groupValues[2]
            else -> return null
        }
        val key = keyOf(keyText) ?: return null
        val label = labelOf(labelText) ?: return null
        return MenuOption(key, label)
    }
}
