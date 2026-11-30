package com.ogenplay.app

import android.app.Activity
import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import java.lang.ref.WeakReference
import kotlin.concurrent.thread

class OgenApp : Application() {
    private var current = WeakReference<Activity>(null)
    private var lastCheck = 0L

    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_DOWNLOADS, getString(R.string.channel_downloads), NotificationManager.IMPORTANCE_LOW)
            )
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_UPDATES, getString(R.string.channel_updates), NotificationManager.IMPORTANCE_DEFAULT)
            )
        }
        DownloadStore.failStale(this)
        NotificationWorker.schedule(this)
        watchScreens()
    }

    /** בכל מסך שעולה: עדכון חובה שממתין חוסם אותו, ופעם בכמה דקות בודקים אם יצאה גרסה. */
    private fun watchScreens() {
        registerActivityLifecycleCallbacks(object : ActivityLifecycleCallbacks {
            override fun onActivityResumed(activity: Activity) {
                AppState.inForeground = true
                current = WeakReference(activity)
                requireUpdate(activity)
                val now = SystemClock.elapsedRealtime()
                val due = lastCheck == 0L || now - lastCheck > CHECK_INTERVAL_MS
                if (due) lastCheck = now
                thread {
                    if (due && Updater.check(this@OgenApp) != null) {
                        Handler(Looper.getMainLooper()).post {
                            val shown = current.get()
                            if (AppState.inForeground && shown != null) requireUpdate(shown)
                        }
                    }
                    InstallReport.send(this@OgenApp)
                }
            }

            override fun onActivityPaused(activity: Activity) {
                AppState.inForeground = false
            }

            override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
            override fun onActivityStarted(activity: Activity) {}
            override fun onActivityStopped(activity: Activity) {}
            override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
            override fun onActivityDestroyed(activity: Activity) {}
        })
    }

    private fun requireUpdate(activity: Activity) {
        if (activity is UpdateActivity || activity.isFinishing || Updater.pending(this) == null) return
        activity.startActivity(Intent(activity, UpdateActivity::class.java))
    }

    companion object {
        private const val CHECK_INTERVAL_MS = 10 * 60 * 1000L
        const val CHANNEL_DOWNLOADS = "downloads"
        const val CHANNEL_UPDATES = "updates"
    }
}

object AppState {
    /** true כל עוד אחד ממסכי האפליקציה מוצג. */
    @Volatile
    var inForeground = false
}
