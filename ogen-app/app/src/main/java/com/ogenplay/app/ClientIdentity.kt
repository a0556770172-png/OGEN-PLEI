package com.ogenplay.app

import android.webkit.CookieManager
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** מזדהה מול השרת כאפליקציה הרשמית, בעוגייה חתומה (ראו lib/clientGuard.ts באתר). */
object ClientIdentity {
    /** האסימון החתום, או null בבנייה בלי מפתח. */
    fun token(): String? {
        if (BuildConfig.CLIENT_SECRET.isEmpty()) return null
        val payload = "v1.android.${System.currentTimeMillis() / 1000}"
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(BuildConfig.CLIENT_SECRET.toByteArray(), "HmacSHA256"))
        val signature = mac.doFinal(payload.toByteArray()).joinToString("") { "%02x".format(it) }
        return "$payload.$signature"
    }

    fun apply() {
        val token = token() ?: return
        val cookie = "ogen_client=$token; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax"
        val manager = CookieManager.getInstance()
        manager.setCookie(Config.BASE, cookie)
        manager.setCookie("https://www.${Config.HOST}", cookie)
    }
}
