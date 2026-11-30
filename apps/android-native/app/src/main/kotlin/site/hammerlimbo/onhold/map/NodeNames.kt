// Short names for the map's nodes and options, the same rules as
// apps/web/src/map/node-names.ts. A menu is named by the option that led to
// it, an outcome in words. Drawing only: the full prompt stays in "The path
// so far" and in each node's spoken label. Pure Kotlin.
package site.hammerlimbo.onhold.map

import site.hammerlimbo.onhold.core.MapView
import site.hammerlimbo.onhold.core.MapViewAction
import site.hammerlimbo.onhold.core.MapViewNode
import site.hammerlimbo.onhold.core.NodeKind
import site.hammerlimbo.onhold.core.OutcomeKind

object NodeNames {
    /** Plain words for each outcome, as OUTCOME_WORDS in apps/web/src/map/words.ts. */
    fun outcomeWords(outcome: OutcomeKind?): String = when (outcome) {
        OutcomeKind.Queue -> "Queue"
        OutcomeKind.Person -> "Person"
        OutcomeKind.Message -> "Message"
        OutcomeKind.CutOff -> "Cut off"
        OutcomeKind.Unknown, null -> "Unknown"
    }

    private val ARTICLE = Regex("""^(?:a|an|the|your|my|our)\s+""", RegexOption.IGNORE_CASE)

    // Words a clipped name must not end on, so it never stops mid-clause.
    private val DANGLING = setOf(
        "a", "an", "the", "of", "to", "for", "and", "or", "but", "if", "in", "on", "at", "with", "who", "that", "is",
        "are", "your", "my",
    )

    // Imperatives that start an option read as an action ("Pay a bill"), so
    // "<label> queue" would read wrongly.
    private val ACTION = setOf(
        "report", "pay", "speak", "talk", "hear", "check", "cancel", "leave", "get", "make", "change", "track", "order",
        "book", "renew", "update", "ask", "request", "find", "start", "stop", "add", "reset", "close", "open", "return",
        "schedule",
    )
    private const val LABEL_WORDS = 5
    private const val NOUN_PHRASE_WORDS = 3
    private const val FALLBACK_WORDS = 4
    private val FIRST_SENTENCE = Regex("""[.!?:]\s|[.!?:]$""")
    private val SPACES = Regex("""\s+""")

    /**
     * The first words of a text's first sentence, ended before a clause that
     * would be cut: "Report a power cut or flickering lights" gives "Report a power cut".
     */
    fun clip(text: String, maxWords: Int): String {
        val sentence = text.split(FIRST_SENTENCE).first().replace(Regex("[,;]"), " ").trim()
        val words = sentence.split(SPACES).filter { it.isNotEmpty() }
        if (words.isEmpty()) return ""
        var kept = words.take(maxWords).toMutableList()
        if (kept.size < words.size) {
            val cut = kept.indexOfLast { it == "or" || it == "and" }
            if (cut > 0) kept = kept.take(cut).toMutableList()
            while (kept.size > 1 && kept.last().lowercase() in DANGLING) kept.removeAt(kept.lastIndex)
        }
        return kept.joinToString(" ").replaceFirstChar { it.uppercaseChar() }
    }

    /**
     * The short label drawn on an option not taken: whole words, at most
     * [maxWords] and [maxChars], never ending on a dangling word.
     */
    fun shortLabel(text: String, maxWords: Int = 5, maxChars: Int = 24): String {
        var label = clip(text, maxWords)
        while (label.length > maxChars && label.contains(' ')) {
            val words = label.split(' ').toMutableList()
            words.removeAt(words.lastIndex)
            while (words.size > 1 && words.last().lowercase() in DANGLING) words.removeAt(words.lastIndex)
            label = words.joinToString(" ")
        }
        return label
    }

    // "A refund" gives "Refund queue"; an action or a long label gives "Queue".
    private fun queueName(label: String?): String {
        val queue = outcomeWords(OutcomeKind.Queue)
        if (label == null) return queue
        val noun = label.replaceFirst(ARTICLE, "")
        val words = noun.split(SPACES)
        if (words.size > NOUN_PHRASE_WORDS || words.first().lowercase() in ACTION) return queue
        return "${noun.replaceFirstChar { it.uppercaseChar() }} queue"
    }

    /** The short name drawn on each node of [view], by node ID. */
    fun of(view: MapView): Map<String, String> {
        val byId = view.nodes.associateBy { it.id }
        val edgeTo = view.edges.associateBy { it.childId }
        fun optionLabel(node: MapViewNode): String? {
            val action = edgeTo[node.id]?.action as? MapViewAction.Key ?: return null
            val parentText = node.parentId?.let { byId[it] }?.text ?: return null
            return MenuOptions.parse(parentText).firstOrNull { it.key == action.keys }?.label
        }
        val names = LinkedHashMap<String, String>()
        for (node in view.nodes) {
            names[node.id] = when (node.kind) {
                NodeKind.Start -> "Call start"
                NodeKind.Outcome ->
                    if (node.outcome == OutcomeKind.Queue) queueName(optionLabel(node)) else outcomeWords(node.outcome)
                NodeKind.Prompt -> {
                    if (node.parentId != null && byId[node.parentId]?.kind == NodeKind.Start) {
                        "Main menu"
                    } else {
                        val label = optionLabel(node)
                        val action = edgeTo[node.id]?.action
                        val own = clip(node.text ?: "", FALLBACK_WORDS)
                        val fallback = when {
                            action is MapViewAction.Key -> "Menu after ${action.keys}"
                            own.isEmpty() -> "Menu"
                            else -> own
                        }
                        if (label == null) fallback else clip(label, LABEL_WORDS)
                    }
                }
            }
        }
        return names
    }
}
