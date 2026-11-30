package com.ogenplay.app

import android.net.Uri

object Config {
    const val HOST = "ogenplay.com"
    const val BASE = "https://$HOST"
    const val AUTH_COOKIE = "sb-ogenplay-auth-token"
    const val VERSION_URL = "$BASE/app-version.json"

    /** גרסת Chrome המינימלית שבה האתר מוצג כראוי. */
    const val MIN_WEBVIEW_MAJOR = 80

    fun isSite(uri: Uri): Boolean =
        uri.scheme == "https" && (uri.host == HOST || uri.host == "www.$HOST")

    /** קישור הורדה חתום מאחסון הקבצים של האתר. */
    fun isFileDownload(uri: Uri): Boolean =
        uri.isHierarchical && uri.scheme == "https" &&
            uri.host?.endsWith(".r2.cloudflarestorage.com") == true &&
            !uri.getQueryParameter("response-content-disposition").isNullOrEmpty()
}
