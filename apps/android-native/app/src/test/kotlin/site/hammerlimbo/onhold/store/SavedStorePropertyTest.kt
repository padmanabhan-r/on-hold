package site.hammerlimbo.onhold.store

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import site.hammerlimbo.onhold.core.FinalCallStatus
import site.hammerlimbo.onhold.core.activePath
import site.hammerlimbo.onhold.core.loadBundledAssets
import java.io.File
import kotlin.random.Random

/**
 * Property 6: saved state round-trips and is idempotent. Seeded cases built
 * from the bundled Map_Views, each saved, the store closed and reopened on
 * the same file, and read back.
 *
 * **Validates: Requirements 7.1, 7.2**
 */
class SavedStorePropertyTest {
    @get:Rule val folder = TemporaryFolder()

    private val views = loadBundledAssets().mapViews.let { it.main + it.joined + it.missed }
    private val companies = listOf("demo-helpline", "acme-power", "north-gas")

    private fun randomMenu(random: Random) = SavedMenu(
        companyId = companies[random.nextInt(companies.size)],
        mapView = views[random.nextInt(views.size)],
        savedAt = random.nextLong(0, 4_000_000_000_000),
    )

    private fun randomCall(random: Random, id: String): CallRecord {
        val view = views[random.nextInt(views.size)]
        return CallRecord(
            id = id,
            startedAt = random.nextLong(0, 4_000_000_000_000),
            companyId = companies[random.nextInt(companies.size)],
            outcome = FinalCallStatus.entries[random.nextInt(FinalCallStatus.entries.size)],
            holdSeconds = random.nextInt(0, 3_600),
            path = view.activePath(),
            summary = if (random.nextBoolean()) "Summary ${random.nextInt()} “quoted”" else null,
            joined = random.nextBoolean(),
            mapView = if (random.nextBoolean()) view else null,
        )
    }

    /** Runs [block] on a store open on [file], then closes it, so the next open reads the file afresh. */
    private fun <T> withStore(file: File, block: suspend (SavedStore) -> T): T = runBlocking {
        val job = Job()
        val store = SavedStore.open(file, CoroutineScope(Dispatchers.IO + job))
        try {
            block(store)
        } finally {
            job.cancelAndJoin()
        }
    }

    @Test
    fun savedMenusAndCallsComeBackEqualAfterReopening() {
        repeat(30) { seed ->
            val random = Random(seed)
            val file = File(folder.newFolder(), "saved.json")
            val menus = List(random.nextInt(1, 4)) { randomMenu(random) }
            val calls = List(random.nextInt(1, 5)) { randomCall(random, "call-$seed-$it") }
            withStore(file) { store ->
                menus.forEach { store.saveMenu(it) }
                calls.forEach { store.saveCall(it) }
            }
            val read = withStore(file) { it.current() }
            val expectedMenus = menus.associateBy { it.companyId }
            assertEquals("seed $seed", expectedMenus.size, read.menus.size)
            for (menu in read.menus) assertEquals("seed $seed", expectedMenus[menu.companyId], menu)
            assertEquals("seed $seed", calls, read.calls)
        }
    }

    @Test
    fun savingTheSameCompanyTwiceLeavesOneMenu() {
        repeat(30) { seed ->
            val random = Random(1_000 + seed)
            val file = File(folder.newFolder(), "saved.json")
            val first = randomMenu(random)
            val second = randomMenu(random).copy(companyId = first.companyId)
            withStore(file) { store ->
                store.saveMenu(first)
                store.saveMenu(second)
                store.saveMenu(second)
            }
            val read = withStore(file) { it.current() }
            assertEquals("seed $seed", listOf(second), read.menus)
        }
    }

    @Test
    fun savingTheSameCallAgainReplacesItInPlace() {
        val random = Random(7)
        val file = File(folder.newFolder(), "saved.json")
        val a = randomCall(random, "a")
        val b = randomCall(random, "b")
        val aWithSummary = a.copy(summary = "Pressed 2, then 1.")
        withStore(file) { store ->
            store.saveCall(a)
            store.saveCall(b)
            store.saveCall(aWithSummary)
        }
        assertEquals(listOf(aWithSummary, b), withStore(file) { it.current() }.calls)
    }

    @Test
    fun onlyTheNewestCallsAreKept() {
        val random = Random(11)
        val file = File(folder.newFolder(), "saved.json")
        val calls = List(SavedState.MAX_CALLS + 5) { randomCall(random, "call-$it") }
        withStore(file) { store -> calls.forEach { store.saveCall(it) } }
        assertEquals(calls.takeLast(SavedState.MAX_CALLS), withStore(file) { it.current() }.calls)
    }

    @Test
    fun aFileThatCantBeReadFallsBackToEmpty() {
        val file = File(folder.newFolder(), "saved.json")
        file.writeText("{ this is not the saved state")
        assertEquals(SavedState(), withStore(file) { it.current() })
        // And the store works again afterwards.
        val menu = randomMenu(Random(3))
        withStore(file) { it.saveMenu(menu) }
        assertEquals(listOf(menu), withStore(file) { it.current() }.menus)
    }
}
