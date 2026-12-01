// Keeps the call on screen running with the app in the background or the screen
// off (Requirement 6.1; a real call, Requirement 15). For a real call the
// service is a `dataSync` one that keeps the App_Socket open, its notification
// names the company, and a person answering posts the alert that the phone
// will ring, full screen where the system allows it. The call itself stays in the app's CallSession; this
// `shortService` foreground service only keeps the process out of the cached
// state, holds a partial wake lock so the replay's timers keep firing with the
// screen off, posts "A person answered" with a Join action the moment a person
// answers, on screen or not (6.2), and stops itself when the call ends.
//
// Why a shortService: https://developer.android.com/develop/background-work/services/fgs/service-types#short-service
// Why a wake lock: a foreground service does not keep the CPU awake, and the
// replay's timers (Handler.postDelayed) count uptime, which stops while the
// CPU suspends. https://developer.android.com/develop/background-work/background-tasks/awake
package site.hammerlimbo.onhold.call

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import site.hammerlimbo.onhold.OnHoldApplication
import site.hammerlimbo.onhold.live.LiveCallSession

class CallService : Service() {
    private var scope: CoroutineScope? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var stopped = false

    /** The call this service was started for: the sample or the real call. */
    private val session: CallHost get() = (application as OnHoldApplication).activeCall.host.value
    private var kind = CallKind.Sample

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Every startForegroundService must be answered by startForeground, even when stopping at once.
        CallNotifications.ensureChannels(this)
        val host = session
        if (scope != null && host.kind != kind) {
            // A new kind of call while the service still ran for the last one: follow the new one.
            scope?.cancel()
            scope = null
        }
        kind = host.kind
        val company = (host as? LiveCallSession)?.companyName
        ServiceCompat.startForeground(
            this,
            CallNotifications.ONGOING_ID,
            if (kind == CallKind.Real) CallNotifications.ongoingReal(this, company) else CallNotifications.ongoing(this),
            // The type exists from Android 14; earlier versions take no type and set no timeout.
            serviceTypeFor(kind, Build.VERSION.SDK_INT),
        )
        stopped = false
        if (session.liveCallId.value == null) {
            stop()
            return START_NOT_STICKY
        }
        holdWakeLock()
        if (scope == null) watch(host)
        // A shortService can't be sticky; nor should a replay or a real call restart on its own.
        return START_NOT_STICKY
    }

    private fun watch(session: CallHost) {
        val watching = MainScope().also { scope = it }
        watching.launch {
            session.events.collect { event ->
                when (personAlertFor(event.event)) {
                    PersonAlert.Post -> if (session.kind == CallKind.Real) {
                        CallNotifications.postPhoneWillRing(this@CallService)
                    } else {
                        CallNotifications.postPersonAnswered(this@CallService)
                    }
                    PersonAlert.Cancel -> CallNotifications.cancelPersonAnswered(this@CallService)
                    PersonAlert.Keep -> Unit
                }
            }
        }
        // Stops on call_ended: the session's live call ID turns null, whether the
        // Recording ended, the user tapped End, or onTimeout ended it.
        watching.launch {
            session.liveCallId.collect { if (it == null) stop() }
        }
    }

    /**
     * About 3 minutes after startForeground (Android 14+). Ends the call, which
     * delivers call_ended{ended} so it is saved like any ended call, then stops
     * at once, inside the few seconds the system allows. On Android 15+ the
     * system also calls `onTimeout(startId, fgsType)`, whose default does nothing.
     */
    override fun onTimeout(startId: Int) {
        session.end()
        stop()
    }

    /**
     * Android 15+: a `dataSync` service gets this after 6 hours in a day,
     * far past any real call, and must stop within seconds.
     */
    override fun onTimeout(startId: Int, fgsType: Int) {
        session.end()
        stop()
    }

    override fun onDestroy() {
        releaseWakeLock()
        scope?.cancel()
        scope = null
        super.onDestroy()
    }

    private fun stop() {
        if (stopped) return
        stopped = true
        releaseWakeLock()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun holdWakeLock() {
        val lock = wakeLock ?: (getSystemService(Context.POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG)
            // Not counted: a second start re-arms the timeout and one release frees it.
            .apply { setReferenceCounted(false) }
            .also { wakeLock = it }
        lock.acquire(if (kind == CallKind.Real) BackgroundCallLimits.REAL_WAKE_LOCK_MS else BackgroundCallLimits.WAKE_LOCK_MS)
    }

    private fun releaseWakeLock() {
        wakeLock?.let { if (it.isHeld) it.release() }
    }

    companion object {
        private const val WAKE_LOCK_TAG = "OnHold:CallService"

        /**
         * Starts the service for the live call. Call it from the tap that
         * started the call, while the app is on screen: a foreground service
         * can't be started from the background
         * (https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start).
         * If the system refuses anyway, the call still plays while the app is open.
         */
        fun start(context: Context) {
            try {
                ContextCompat.startForegroundService(context, Intent(context, CallService::class.java))
            } catch (_: IllegalStateException) {
                // ForegroundServiceStartNotAllowedException (Android 12+) is an IllegalStateException.
            }
        }
    }
}
