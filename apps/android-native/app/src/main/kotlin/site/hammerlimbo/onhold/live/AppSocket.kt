// The App_Socket (wss://call.hammerlimbo.site/api/socket), as the web's
// LiveSource opens it: the session cookie and the app's Origin on the upgrade,
// JSON text messages both ways. Behind an interface so tests drive a fake.
package site.hammerlimbo.onhold.live

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import site.hammerlimbo.onhold.net.LIVE_SERVER

/** What the socket reports. Called on OkHttp's thread: hand off to the session's thread. */
interface SocketEvents {
    fun opened()

    fun message(text: String)

    /** Closed or failed: the session decides whether to reconnect. */
    fun closed()
}

/** One open socket. */
interface SocketLink {
    fun send(text: String): Boolean

    fun close()
}

fun interface SocketConnector {
    fun connect(events: SocketEvents): SocketLink
}

/** The real connector: OkHttp, whose cookie jar carries the session onto the upgrade. */
class OkHttpSocketConnector(
    private val client: OkHttpClient,
    private val base: String = LIVE_SERVER,
) : SocketConnector {
    override fun connect(events: SocketEvents): SocketLink {
        val url = base.trimEnd('/').replaceFirst("https://", "wss://").replaceFirst("http://", "ws://") + "/api/socket"
        val request = Request.Builder().url(url).header("Origin", base.trimEnd('/')).build()
        val socket = client.newWebSocket(
            request,
            object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) = events.opened()

                override fun onMessage(webSocket: WebSocket, text: String) = events.message(text)

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = events.closed()

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = events.closed()
            },
        )
        return object : SocketLink {
            override fun send(text: String): Boolean = socket.send(text)

            override fun close() {
                socket.close(1000, null)
            }
        }
    }
}
