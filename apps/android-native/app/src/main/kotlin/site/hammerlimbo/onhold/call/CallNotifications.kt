// The demo call's two notifications, each on its own channel: the quiet
// ongoing one the foreground service must show, and the loud one when a person
// answers while the app is not on screen (Requirement 6.2). Tapping either
// opens the app at the live call. The words say what is real: a recorded demo,
// a fictional company and a simulated agent. No phone number appears.
package site.hammerlimbo.onhold.call

import android.Manifest
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import site.hammerlimbo.onhold.MainActivity
import site.hammerlimbo.onhold.R

object CallNotifications {
    /** Low importance: no sound, no pop-up. Required while the service runs. */
    const val ONGOING_CHANNEL = "demo_call"

    /** High importance, with sound and vibration. */
    const val PERSON_CHANNEL = "person_answered"

    const val ONGOING_ID = 1
    const val PERSON_ID = 2

    /** The action of the intent both notifications open, read by MainActivity. */
    const val ACTION_OPEN_LIVE_CALL = "site.hammerlimbo.onhold.action.OPEN_LIVE_CALL"

    /** The Join action's intent: it opens the live call and joins, read by MainActivity. */
    const val ACTION_JOIN_LIVE_CALL = "site.hammerlimbo.onhold.action.JOIN_LIVE_CALL"

    private val VIBRATION = longArrayOf(0, 250, 150, 250)

    /** Creates both channels; safe to call again (the system keeps the user's changes). */
    fun ensureChannels(context: Context) {
        val manager = NotificationManagerCompat.from(context)
        manager.createNotificationChannelsCompat(
            listOf(
                NotificationChannelCompat.Builder(ONGOING_CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
                    .setName(context.getString(R.string.channel_ongoing_name))
                    .setDescription(context.getString(R.string.channel_ongoing_description))
                    .setShowBadge(false)
                    .build(),
                // IMPORTANCE_HIGH sounds the default notification sound and pops up.
                NotificationChannelCompat.Builder(PERSON_CHANNEL, NotificationManagerCompat.IMPORTANCE_HIGH)
                    .setName(context.getString(R.string.channel_person_name))
                    .setDescription(context.getString(R.string.channel_person_description))
                    .setVibrationEnabled(true)
                    .setVibrationPattern(VIBRATION)
                    .build(),
            ),
        )
    }

    /** Whether a notification posted now would be shown (the Android 13+ permission, or the user's switch). */
    fun canPost(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return false
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    /** The foreground service's notification. */
    fun ongoing(context: Context): Notification =
        NotificationCompat.Builder(context, ONGOING_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.notify_ongoing_title))
            .setContentText(context.getString(R.string.notify_ongoing_text))
            .setStyle(NotificationCompat.BigTextStyle().bigText(context.getString(R.string.notify_ongoing_text)))
            .setContentIntent(openLiveCall(context))
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()

    /** A real call's ongoing notification: On Hold is on the line and waiting for a person. */
    fun ongoingReal(context: Context, company: String?): Notification {
        val text = context.getString(R.string.notify_real_text, company ?: context.getString(R.string.notify_real_company))
        return NotificationCompat.Builder(context, ONGOING_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.notify_real_title))
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(openLiveCall(context))
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setUsesChronometer(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    /**
     * A real call's person alert: a person answered, and the server is about
     * to ring this phone, so answering it and pressing 1 joins. High
     * importance with sound and vibration; full screen over the lock screen
     * where the system lets this app use full-screen intents (Android 14+
     * asks the user; earlier versions allow it), else a heads-up alert. It
     * names no number and stays up until the user joins or the call ends.
     */
    fun postPhoneWillRing(context: Context) {
        if (!canPost(context)) return
        val text = context.getString(R.string.notify_ring_text)
        val builder = NotificationCompat.Builder(context, PERSON_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.notify_person_title))
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(openLiveCall(context))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setColor(ContextCompat.getColor(context, R.color.green))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_SOUND)
            .setVibrate(VIBRATION)
            .setTimeoutAfter(REAL_ALERT_MS)
        if (canUseFullScreen(context)) builder.setFullScreenIntent(fullScreenLiveCall(context), true)
        try {
            NotificationManagerCompat.from(context).notify(PERSON_ID, builder.build())
        } catch (_: SecurityException) {
            // The permission was revoked between the check and the post: the in-app moment still shows.
        }
    }

    /** Whether a full-screen intent will be shown: always below Android 14, the user's grant from 14. */
    fun canUseFullScreen(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE ||
            context.getSystemService(android.app.NotificationManager::class.java).canUseFullScreenIntent()

    /** Whether [intent] is the real call's full-screen alert, which may show over the lock screen. */
    fun isFullScreen(intent: Intent?): Boolean = intent?.getBooleanExtra(EXTRA_FULL_SCREEN, false) == true

    /**
     * Posts "A person answered": a heads-up alert on its high-importance
     * channel, with sound and vibration, shown in full on the lock screen
     * (it holds nothing private: a fictional company and a simulated agent).
     * Tapping it opens the live call; its Join action opens the live call and
     * joins. It counts down and times out with the Join_Window. No full-screen
     * intent: the heads-up alert and the lock screen carry it. Does nothing
     * when notifications are off (Requirement 6.5: the replay and the in-app
     * green moment run either way).
     */
    fun postPersonAnswered(context: Context) {
        if (!canPost(context)) return
        val text = context.getString(R.string.notify_person_text)
        val notification = NotificationCompat.Builder(context, PERSON_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(context.getString(R.string.notify_person_title))
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(openLiveCall(context))
            .addAction(
                NotificationCompat.Action.Builder(
                    R.drawable.ic_notification,
                    context.getString(R.string.notify_person_join),
                    joinLiveCall(context),
                ).build(),
            )
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setColor(ContextCompat.getColor(context, R.color.green))
            .setAutoCancel(true)
            // The time left to join, counting down, so the alert never shows a stale number.
            .setWhen(System.currentTimeMillis() + BackgroundCallLimits.JOIN_WINDOW_MS)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            // Below Android 8 the channel's settings don't exist; minSdk 26 has them, these match.
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_SOUND)
            .setVibrate(VIBRATION)
            .setTimeoutAfter(BackgroundCallLimits.JOIN_WINDOW_MS)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(PERSON_ID, notification)
        } catch (_: SecurityException) {
            // The permission was revoked between the check and the post: the in-app moment still shows.
        }
    }

    fun cancelPersonAnswered(context: Context) {
        NotificationManagerCompat.from(context).cancel(PERSON_ID)
    }

    /** Whether [intent] came from one of these notifications. */
    fun opensLiveCall(intent: Intent?): Boolean =
        intent?.action == ACTION_OPEN_LIVE_CALL || intent?.action == ACTION_JOIN_LIVE_CALL

    /** Whether [intent] is the Join action's: open the live call and join. */
    fun joinsLiveCall(intent: Intent?): Boolean = intent?.action == ACTION_JOIN_LIVE_CALL

    private fun openLiveCall(context: Context): PendingIntent = activityIntent(context, ACTION_OPEN_LIVE_CALL, REQUEST_OPEN)

    private fun joinLiveCall(context: Context): PendingIntent = activityIntent(context, ACTION_JOIN_LIVE_CALL, REQUEST_JOIN)

    private fun fullScreenLiveCall(context: Context): PendingIntent =
        activityIntent(context, ACTION_OPEN_LIVE_CALL, REQUEST_FULL_SCREEN) { putExtra(EXTRA_FULL_SCREEN, true) }

    private fun activityIntent(context: Context, action: String, request: Int, extras: Intent.() -> Unit = {}): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .setAction(action)
            // Reuse the running activity (onNewIntent) instead of stacking a second one.
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .apply(extras)
        return PendingIntent.getActivity(
            context,
            request,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }

    private const val REQUEST_OPEN = 0
    private const val REQUEST_JOIN = 1
    private const val REQUEST_FULL_SCREEN = 2
    private const val EXTRA_FULL_SCREEN = "site.hammerlimbo.onhold.extra.FULL_SCREEN"

    /** The real call's alert stays up at most this long; the join window is at most 5 minutes. */
    private const val REAL_ALERT_MS = 6 * 60_000L
}
