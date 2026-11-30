package com.ogenplay.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.CookieManager
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

/**
 * עדכונים לאפליקציות שהורדו מהחנות דרך האפליקציה.
 *
 * האתר יודע אילו אפליקציות המשתמש הוריד ולאילו יצאה גרסה חדשה (/api/apps/updates). כאן
 * זוכרים איזו חבילה במכשיר שייכת לכל אפליקציה בחנות, וכך אפשר לעדכן אותה.
 */
object StoreUpdates {
    /** נתיב קובץ ההורדה -> מזהה האפליקציה בחנות, כפי שדווח מדף האתר. */
    private val pending = ConcurrentHashMap<String, String>()

    fun expect(url: String, appId: String) {
        if (appId.matches(Regex("[0-9a-fA-F-]{36}"))) pending[Uri.parse(url).path.orEmpty()] = appId
    }

    /** נקרא כשקובץ APK מהחנות ירד: שומר את הקשר בין האפליקציה בחנות לחבילה. */
    fun remember(context: Context, url: String, packageName: String) {
        val appId = pending.remove(Uri.parse(url).path.orEmpty()) ?: return
        apps(context).edit().putString(appId, packageName).apply()
    }

    private fun apps(context: Context) = context.getSharedPreferences("store_apps", Context.MODE_PRIVATE)

    private fun installedVersion(context: Context, packageName: String): Long? =
        runCatching { Installer.versionCode(context.packageManager.getPackageInfo(packageName, 0)) }.getOrNull()

    /** קריאות רשת. מחזיר כמה עדכונים נמצאו (והותקנו או הוצעו). */
    @Synchronized
    fun run(context: Context): Int {
        val known = apps(context)
        if (known.all.isEmpty()) return 0
        val body = request("/api/apps/updates", "GET") ?: return 0
        val updates = JSONObject(body).optJSONArray("updates") ?: return 0
        val handled = context.getSharedPreferences("store_updates", Context.MODE_PRIVATE)
        val settings = Settings(context)
        var found = 0
        for (i in 0 until updates.length()) {
            val update = updates.getJSONObject(i)
            val appId = update.optString("appId")
            val version = update.optString("currentVersion")
            val packageName = known.getString(appId, null) ?: continue
            val installed = installedVersion(context, packageName) ?: continue
            // כל גרסה מטופלת פעם אחת
            if (handled.getString(appId, null) == version) continue
            val name = update.optString("name")
            found++
            if (settings.autoUpdateApps && Installer.allowed(context)) {
                if (runCatching { install(context, appId, name, packageName, installed) }.isFailure) continue
            } else {
                val page = Intent(Intent.ACTION_VIEW, Uri.parse("${Config.BASE}/apps/$appId"), context, MainActivity::class.java)
                Installer.notify(context, appId.hashCode(), name, context.getString(R.string.app_update_available, version), page)
            }
            handled.edit().putString(appId, version).apply()
        }
        return found
    }

    private fun install(context: Context, appId: String, name: String, packageName: String, installed: Long) {
        val body = request("/api/download/$appId", "POST") ?: throw IOException("no download link")
        val url = Uri.parse(JSONObject(body).getString("url"))
        if (!Config.isFileDownload(url)) throw IOException("unexpected download address")
        val file = File(context.cacheDir, "store-$appId.apk")
        try {
            val connection = URL(url.toString()).openConnection() as HttpURLConnection
            try {
                connection.connectTimeout = 20_000
                connection.readTimeout = 30_000
                if (connection.responseCode != 200) throw IOException("HTTP ${connection.responseCode}")
                connection.inputStream.use { input -> file.outputStream().use { input.copyTo(it) } }
            } finally {
                connection.disconnect()
            }
            val info = Installer.inspect(context, file) ?: return
            // רק אותה חבילה בדיוק, ורק גרסה חדשה יותר
            if (info.packageName != packageName || Installer.versionCode(info) <= installed) return
            Installer.install(context, file, packageName, name)
        } finally {
            file.delete()
        }
    }

    /** פנייה לאתר עם ההתחברות של המשתמש. null כשאינו מחובר או שהשרת סירב. */
    private fun request(path: String, method: String): String? {
        val cookies = CookieManager.getInstance()
        val cookie = cookies.getCookie(Config.BASE) ?: return null
        if (!cookie.contains(Config.AUTH_COOKIE)) return null
        val connection = URL(Config.BASE + path).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 20_000
            connection.readTimeout = 20_000
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Cookie", cookie)
            connection.setRequestProperty("Origin", Config.BASE)
            val code = connection.responseCode
            connection.headerFields
                .filterKeys { it != null && it.equals("Set-Cookie", ignoreCase = true) }
                .values.flatten()
                .forEach { cookies.setCookie(Config.BASE, it) }
            cookies.flush()
            return if (code == 200) connection.inputStream.bufferedReader().use { it.readText() } else null
        } finally {
            connection.disconnect()
        }
    }
}
