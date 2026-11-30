package site.hammerlimbo.onhold

import android.app.Application
import android.os.SystemClock
import kotlinx.coroutines.MainScope
import site.hammerlimbo.onhold.call.CallSession
import site.hammerlimbo.onhold.core.Clock
import site.hammerlimbo.onhold.demo.AndroidDemoAssets

class OnHoldApplication : Application() {
    /**
     * The demo call, one per process, created on first use (the assets are
     * parsed then). Its scope is the process's main thread, so the engine is
     * only touched from there. The clock is `SystemClock.uptimeMillis()`
     * because Dispatchers.Main runs `delay` on `Handler.postDelayed`, which
     * counts uptime: the engine's timers and its hold and join counters then
     * share one time base, as ReplayEngine requires.
     */
    val callSession: CallSession by lazy {
        CallSession(AndroidDemoAssets.get(this), MainScope(), Clock { SystemClock.uptimeMillis() })
    }
}
