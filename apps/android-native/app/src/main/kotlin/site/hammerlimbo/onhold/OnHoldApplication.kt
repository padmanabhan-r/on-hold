package site.hammerlimbo.onhold

import android.app.Application
import android.os.SystemClock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import site.hammerlimbo.onhold.call.ActiveCall
import site.hammerlimbo.onhold.call.CallSession
import site.hammerlimbo.onhold.live.ListenPlayer
import site.hammerlimbo.onhold.live.LiveCallSession
import site.hammerlimbo.onhold.live.playListenIn
import site.hammerlimbo.onhold.live.OkHttpSocketConnector
import site.hammerlimbo.onhold.net.CookieStore
import site.hammerlimbo.onhold.net.ServerApi
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.demo.AndroidDemoAssets
import site.hammerlimbo.onhold.store.CallSaver
import site.hammerlimbo.onhold.store.SavedState
import site.hammerlimbo.onhold.store.SavedStore
import java.io.File

class OnHoldApplication : Application() {
    private val storeScope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    /** Saved menus and past calls, in one file in the app's private storage. */
    val savedStore: SavedStore by lazy { SavedStore.open(File(filesDir, "datastore/saved.json"), storeScope) }

    /**
     * The saved menus and past calls as they stand, read once for the whole
     * app and kept current, so a tab or a call's details opens with its
     * content already there (null only before the very first read).
     */
    val savedState: StateFlow<SavedState?> by lazy {
        savedStore.state.stateIn(storeScope, SharingStarted.Eagerly, null)
    }

    /**
     * The demo call, one per process, created on first use (the assets are
     * parsed then). Its scope is the process's main thread, so the engine is
     * only touched from there. The clock is `SystemClock.uptimeMillis()`
     * because Dispatchers.Main runs `delay` on `Handler.postDelayed`, which
     * counts uptime: the engine's timers and its hold and join counters then
     * share one time base, as ReplayEngine requires. Each call is saved when
     * it ends, by a CallSaver that follows the session from its creation.
     */
    override fun onCreate() {
        super.onCreate()
        // Start reading the saved state now, off the main thread, so it is ready before a tab opens.
        savedState
    }

    /** The server's cookies (sign-in and the Anonymous_Id), in no-backup storage. */
    val cookies: CookieStore by lazy { CookieStore(File(noBackupFilesDir, "server-cookies.json")) }

    private val http by lazy { ServerApi.client(cookies) }

    /** The live server's API. */
    val server: ServerApi by lazy { ServerApi(http) }

    /** Which call is on screen: the sample until a real call starts. */
    val activeCall: ActiveCall by lazy { ActiveCall(callSession) }

    /** The real call, one per process, on the main thread like the sample. */
    val liveSession: LiveCallSession by lazy {
        val scope = MainScope()
        LiveCallSession(server, OkHttpSocketConnector(http), scope, Clock { SystemClock.uptimeMillis() }).also { session ->
            CallSaver(session.events, { session.state.value }, savedStore, System::currentTimeMillis, real = { session.companyName }, userEnded = { session.endedByYou }).start(scope)
            // Listen in plays here, not on a screen, so it carries on with the screen off.
            scope.playListenIn(session.listening, session.audio, ListenPlayer(ListenPlayer::audioTrack))
        }
    }

    val callSession: CallSession by lazy {
        val scope = MainScope()
        CallSession(AndroidDemoAssets.get(this), scope, Clock { SystemClock.uptimeMillis() }).also { session ->
            CallSaver(session.events, { session.state.value }, savedStore, System::currentTimeMillis).start(scope)
        }
    }
}
