package com.ogenplay.app

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

data class Update(val versionCode: Int, val versionName: String, val apk: String, val sha256: String, val required: Boolean)

/**
 * עדכון עצמי: בודק את app-version.json באתר, מוריד את ה-APK, מוודא שהוא בדיוק הקובץ שפורסם
 * ומתקין. אנדרואיד עצמו מסרב להתקין עדכון שלא נחתם באותו מפתח.
 * מאנדרואיד 12 ההתקנה יכולה לעבור בלי אישור (אחרי שהאפליקציה כבר עדכנה את עצמה פעם אחת).
 */
object Updater {
    private const val NOTIFICATION_ID = 7001

    /** קריאת רשת - לא מה-thread הראשי. מחזיר null כשאין גרסה חדשה. */
    fun check(): Update? = runCatching {
        val info = JSONObject(open(Config.VERSION_URL) { it.inputStream.bufferedReader().readText() })
        val update = Update(
            info.getInt("versionCode"),
            info.optString("versionName"),
            info.optString("apk"),
            info.optString("sha256").lowercase(),
            info.optInt("minVersionCode") > BuildConfig.VERSION_CODE
        )
        update.takeIf {
            it.versionCode > BuildConfig.VERSION_CODE && it.sha256.length == 64 && Config.isSite(Uri.parse(it.apk))
        }
    }.getOrNull()

    /** קריאת רשת. מוריד, מאמת ומעביר למתקין של המערכת. זורק חריגה אם משהו נכשל. */
    @Synchronized
    fun downloadAndInstall(context: Context, update: Update) {
        val file = File(context.cacheDir, "update.apk")
        if (!file.exists() || sha256(file) != update.sha256) {
            open(update.apk) { connection ->
                connection.inputStream.use { input -> file.outputStream().use { input.copyTo(it) } }
            }
            if (sha256(file) != update.sha256) {
                file.delete()
                throw IOException("checksum mismatch")
            }
        }
        install(context, file)
    }

    fun canInstall(context: Context): Boolean =
        Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()

    fun installSettings(context: Context): Intent =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))

    private fun install(context: Context, file: File) {
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(context.packageName)
        if (Build.VERSION.SDK_INT >= 31) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        try {
            installer.openSession(id).use { session ->
                session.openWrite("app", 0, file.length()).use { out ->
                    file.inputStream().use { it.copyTo(out) }
                    session.fsync(out)
                }
                val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
                val status = PendingIntent.getBroadcast(
                    context, id, Intent(context, InstallReceiver::class.java),
                    PendingIntent.FLAG_UPDATE_CURRENT or mutable
                )
                session.commit(status.intentSender)
            }
        } catch (e: Exception) {
            runCatching { installer.abandonSession(id) }
            throw e
        }
    }

    fun notify(context: Context, text: Int, intent: Intent) {
        val open = PendingIntent.getActivity(
            context, NOTIFICATION_ID, intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(context, OgenApp.CHANNEL_UPDATES)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(context, R.color.primary))
            .setContentTitle(context.getString(R.string.update_title))
            .setContentText(context.getString(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification)
        } catch (e: SecurityException) {
            // אין הרשאת התראות - ההצעה לעדכן תופיע בפתיחה הבאה
        }
    }

    private fun <T> open(url: String, read: (HttpURLConnection) -> T): T {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            connection.useCaches = false
            if (connection.responseCode != 200) throw IOException("HTTP ${connection.responseCode}")
            return read(connection)
        } finally {
            connection.disconnect()
        }
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}

/** תשובת המתקין של המערכת. */
class InstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
                if (AppState.inForeground) context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                else Updater.notify(context, R.string.update_ready, confirm)
            }
            PackageInstaller.STATUS_SUCCESS, PackageInstaller.STATUS_FAILURE_ABORTED -> Unit
            else -> if (AppState.inForeground) {
                Handler(Looper.getMainLooper()).post {
                    Toast.makeText(context.applicationContext, R.string.update_failed, Toast.LENGTH_LONG).show()
                }
            }
        }
    }
}
