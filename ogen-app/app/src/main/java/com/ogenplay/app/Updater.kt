package com.ogenplay.app

import android.content.Context
import android.net.Uri
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

data class Update(val versionCode: Int, val versionName: String, val apk: String, val sha256: String, val notes: String)

/**
 * עדכון עצמי: בודק את app-version.json באתר, מוריד את ה-APK, מוודא שהוא בדיוק הקובץ שפורסם
 * ומתקין. אנדרואיד עצמו מסרב להתקין עדכון שלא נחתם באותו מפתח.
 * מאנדרואיד 12 ההתקנה יכולה לעבור בלי אישור (אחרי שהאפליקציה כבר עדכנה את עצמה פעם אחת).
 */
object Updater {
    private const val KEY = "pending_update"

    /**
     * קריאת רשת - לא מה-thread הראשי. מחזיר null כשאין גרסה חדשה או כשהבדיקה נכשלה.
     * כל גרסה חדשה היא חובה, ולכן היא נשמרת: מסך העדכון מופיע גם בפתיחה הבאה בלי רשת.
     */
    fun check(context: Context): Update? = runCatching {
        val text = open(Config.VERSION_URL) { it.inputStream.bufferedReader().readText() }
        val update = parse(text)
        // תשובה תקינה בלי גרסה חדשה מבטלת חובה קודמת; כשל רשת (או דף חסימה) משאיר אותה
        prefs(context).edit().putString(KEY, if (update == null) null else text).apply()
        update
    }.getOrNull()

    /** העדכון שממתין להתקנה לפי הבדיקה האחרונה. */
    fun pending(context: Context): Update? =
        prefs(context).getString(KEY, null)?.let { runCatching { parse(it) }.getOrNull() }

    private fun prefs(context: Context) = context.getSharedPreferences("app", Context.MODE_PRIVATE)

    /** זורק על טקסט שאינו קובץ גרסה; null כשהגרסה אינה חדשה מהמותקנת. */
    private fun parse(text: String): Update? {
        val info = JSONObject(text)
        val update = Update(
            info.getInt("versionCode"),
            info.optString("versionName"),
            info.optString("apk"),
            info.optString("sha256").lowercase(),
            info.optString("notes")
        )
        return update.takeIf {
            it.versionCode > BuildConfig.VERSION_CODE && it.sha256.length == 64 && Config.isSite(Uri.parse(it.apk))
        }
    }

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
        Installer.install(context, file, context.packageName, context.getString(R.string.app_name))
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
