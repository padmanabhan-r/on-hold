// The server's cookies (the sign-in session and the Anonymous_Id), kept in one
// file in the app's no-backup storage, so they survive a restart but never
// leave the phone in a backup. Nothing here is ever logged.
package site.hammerlimbo.onhold.net

import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import java.io.File

@Serializable
private data class StoredCookie(
    val name: String,
    val value: String,
    val expiresAt: Long,
    val domain: String,
    val path: String,
    val secure: Boolean,
    val httpOnly: Boolean,
    val hostOnly: Boolean,
)

/** A CookieJar over [file] (null: memory only, for tests). [now] is the wall clock. */
class CookieStore(private val file: File?, private val now: () -> Long = System::currentTimeMillis) : CookieJar {
    private val json = Json { ignoreUnknownKeys = true }
    private val cookies = mutableListOf<Cookie>()

    init {
        file?.takeIf { it.isFile }?.let { stored ->
            runCatching {
                json.decodeFromString(ListSerializer(StoredCookie.serializer()), stored.readText()).map { it.toCookie() }
            }.getOrNull()?.let { cookies.addAll(it) }
        }
    }

    @Synchronized
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        for (cookie in cookies) {
            this.cookies.removeAll { it.name == cookie.name && it.domain == cookie.domain && it.path == cookie.path }
            if (cookie.expiresAt > now()) this.cookies.add(cookie)
        }
        persist()
    }

    @Synchronized
    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        val time = now()
        if (cookies.removeAll { it.expiresAt <= time }) persist()
        return cookies.filter { it.matches(url) }
    }

    /** Forgets every cookie: signing out on this phone also forgets its Anonymous_Id. */
    @Synchronized
    fun clear() {
        cookies.clear()
        persist()
    }

    @Synchronized
    fun has(name: String): Boolean = cookies.any { it.name == name && it.expiresAt > now() }

    private fun persist() {
        val target = file ?: return
        target.parentFile?.mkdirs()
        val stored = cookies.filter { it.persistent }.map {
            StoredCookie(it.name, it.value, it.expiresAt, it.domain, it.path, it.secure, it.httpOnly, it.hostOnly)
        }
        val temp = File(target.parentFile, target.name + ".tmp")
        temp.writeText(json.encodeToString(ListSerializer(StoredCookie.serializer()), stored))
        temp.renameTo(target)
    }

    private fun StoredCookie.toCookie(): Cookie = Cookie.Builder()
        .name(name)
        .value(value)
        .expiresAt(expiresAt)
        .path(path)
        .apply { if (hostOnly) hostOnlyDomain(domain) else domain(domain) }
        .apply { if (secure) secure() }
        .apply { if (httpOnly) httpOnly() }
        .build()
}
