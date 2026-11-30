package com.ogenplay.app

import android.annotation.SuppressLint
import android.content.Context
import android.provider.Settings as SystemSettings
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * מדווח לאתר פעם ביום "האפליקציה מותקנת כאן", לספירת ההתקנות בלוח הניהול. נשלחים רק גיבוב של
 * מזהה המכשיר (כדי שהתקנה מחדש לא תיספר פעמיים) ומספר הגרסה - בלי פרטי משתמש.
 */
object InstallReport {
    /** קריאת רשת - לא מה-thread הראשי. */
    @Synchronized
    fun send(context: Context) {
        runCatching { post(context) }
    }

    private fun post(context: Context) {
        val token = ClientIdentity.token() ?: return
        val prefs = context.getSharedPreferences("app", Context.MODE_PRIVATE)
        val today = "${BuildConfig.VERSION_CODE}:${System.currentTimeMillis() / 86_400_000}"
        if (prefs.getString("reported", null) == today) return
        val body = JSONObject()
            .put("id", deviceId(context))
            .put("versionName", BuildConfig.VERSION_NAME)
            .put("versionCode", BuildConfig.VERSION_CODE)
            .toString().toByteArray()
        val connection = URL("${Config.BASE}/api/app-install").openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 15_000
            connection.readTimeout = 15_000
            connection.instanceFollowRedirects = false
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("User-Agent", "OgenPlayApp/${BuildConfig.VERSION_NAME}")
            connection.setRequestProperty("Cookie", "ogen_client=$token")
            connection.outputStream.use { it.write(body) }
            if (connection.responseCode == 200) prefs.edit().putString("reported", today).apply()
        } finally {
            connection.disconnect()
        }
    }

    @SuppressLint("HardwareIds")
    private fun deviceId(context: Context): String {
        val androidId = SystemSettings.Secure.getString(context.contentResolver, SystemSettings.Secure.ANDROID_ID)
        return MessageDigest.getInstance("SHA-256").digest("ogen:$androidId".toByteArray())
            .take(16).joinToString("") { "%02x".format(it) }
    }
}
