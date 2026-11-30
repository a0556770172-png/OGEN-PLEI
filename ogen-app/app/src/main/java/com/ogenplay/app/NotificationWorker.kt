package com.ogenplay.app

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * בודק כל רבע שעה אם יש התראות חדשות באתר ומציג אותן במכשיר. לא תלוי בשירותי Google, ולכן
 * עובד גם במכשירים שאין בהם. משתמש בהתחברות הקיימת של האפליקציה - לא נשמרת סיסמה.
 */
class NotificationWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        val context = applicationContext
        InstallReport.send(context)
        // כשהאפליקציה פתוחה האתר מציג בעצמו, ושני רענוני התחברות במקביל עלולים לנתק
        if (AppState.inForeground) return Result.success()
        runCatching { update(context) }
        if (networkAllowed(context)) runCatching { StoreUpdates.run(context) }
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return Result.success()
        // כשל רשת - פשוט ננסה שוב בעוד רבע שעה
        runCatching { check(context) }
        return Result.success()
    }

    /** גרסה חדשה של עוגן פליי: מאנדרואיד 12 מתקינים ברקע, אחרת מציעים בהתראה. */
    private fun update(context: Context) {
        val update = Updater.check(context) ?: return
        val prefs = context.getSharedPreferences("app", Context.MODE_PRIVATE)
        // ניסיון אחד לכל גרסה, כדי לא להציק כל רבע שעה
        if (prefs.getInt("background_update", 0) >= update.versionCode) return
        if (Settings(context).autoUpdateSelf && Build.VERSION.SDK_INT >= 31 && Installer.allowed(context)) {
            if (!networkAllowed(context)) return
            Updater.downloadAndInstall(context, update)
        } else {
            Installer.notify(
                context, 7001, context.getString(R.string.update_title), context.getString(R.string.update_body),
                Intent(context, MainActivity::class.java)
            )
        }
        prefs.edit().putInt("background_update", update.versionCode).apply()
    }

    private fun networkAllowed(context: Context): Boolean =
        !Settings(context).wifiOnly ||
            context.getSystemService(ConnectivityManager::class.java)?.isActiveNetworkMetered == false

    private fun check(context: Context) {
        val cookies = CookieManager.getInstance()
        val cookie = cookies.getCookie(Config.BASE) ?: return
        if (!cookie.contains(Config.AUTH_COOKIE)) return

        val connection = URL("${Config.BASE}/api/notifications/feed").openConnection() as HttpURLConnection
        val body = try {
            connection.connectTimeout = 20_000
            connection.readTimeout = 20_000
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Cookie", cookie)
            val code = connection.responseCode
            // אם השרת חידש את ההתחברות - שומרים, אחרת המשתמש ינותק
            connection.headerFields
                .filterKeys { it != null && it.equals("Set-Cookie", ignoreCase = true) }
                .values.flatten()
                .forEach { cookies.setCookie(Config.BASE, it) }
            cookies.flush()
            if (code != 200) return
            connection.inputStream.bufferedReader().use { it.readText() }
        } finally {
            connection.disconnect()
        }

        val array = JSONObject(body).optJSONArray("items") ?: return
        val items = (0 until array.length()).map { array.getJSONObject(it) }
        val prefs = context.getSharedPreferences("notifications", Context.MODE_PRIVATE)
        // משתמש אחר באותו מכשיר לא מקבל הצפה של התראות ישנות
        val seen = prefs.getStringSet("known", null)
        prefs.edit().putStringSet("known", items.map { it.optString("id") }.toSet()).apply()
        // בבדיקה הראשונה לא מציגים את כל מה שכבר היה
        if (seen == null) return
        items.filter { it.isNull("seen_at") && it.optString("id") !in seen }
            .take(5)
            .reversed()
            .forEach { show(context, it) }
    }

    private fun show(context: Context, item: JSONObject) {
        val id = item.optString("id").hashCode()
        val path = if (item.isNull("url")) "/notifications" else item.optString("url")
        val target = if (path.startsWith("/") && !path.startsWith("//")) Config.BASE + path else "${Config.BASE}/notifications"
        val open = PendingIntent.getActivity(
            context, id,
            Intent(Intent.ACTION_VIEW, Uri.parse(target), context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val text = if (item.isNull("body")) "" else item.optString("body")
        val notification = NotificationCompat.Builder(context, OgenApp.CHANNEL_UPDATES)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.primary))
            .setContentTitle(item.optString("title"))
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(id, notification)
        } catch (e: SecurityException) {
            // אין הרשאת התראות
        }
    }

    companion object {
        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<NotificationWorker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context)
                .enqueueUniquePeriodicWork("notifications", ExistingPeriodicWorkPolicy.KEEP, request)
        }
    }
}
