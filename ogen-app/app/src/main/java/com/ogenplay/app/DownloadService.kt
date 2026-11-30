package com.ogenplay.app

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * מוריד קבצים ברקע עם התראת התקדמות. ההורדה נעשית מתוך האפליקציה (ולא ע"י מנהל ההורדות של
 * המערכת) כדי שגם מאחורי סינון עם תעודה משלו היא תעבוד, ואם החיבור נקטע - ממשיכה מאותה נקודה.
 */
class DownloadService : Service() {

    private val pool = Executors.newFixedThreadPool(3)
    private val main = Handler(Looper.getMainLooper())
    private var active = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startAsForeground()
        val cancel = intent?.getLongExtra(EXTRA_CANCEL, 0L) ?: 0L
        val url = intent?.getStringExtra(EXTRA_URL)
        val name = intent?.getStringExtra(EXTRA_NAME)
        if (cancel != 0L) {
            if (running.containsKey(cancel)) cancelled.add(cancel)
        } else if (url != null && name != null) {
            enqueue(url, Files.safeName(name))
        }
        if (active == 0) finish()
        return START_NOT_STICKY
    }

    private fun startAsForeground() {
        val notification = builder(getString(R.string.downloading)).setOngoing(true).setProgress(0, 0, true).build()
        val type = if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
        ServiceCompat.startForeground(this, FOREGROUND_ID, notification, type)
    }

    private fun enqueue(url: String, name: String) {
        // אותו קובץ לא יורד פעמיים במקביל (הקישור החתום שונה בכל פעם, לכן משווים נתיב)
        val key = Uri.parse(url).path.orEmpty()
        if (running.containsValue(key)) {
            Toast.makeText(this, R.string.download_busy, Toast.LENGTH_SHORT).show()
            return
        }
        val id = System.currentTimeMillis()
        running[id] = key
        active++
        DownloadStore.put(this, DownloadItem(id, name, "", 0, 0, DownloadItem.State.RUNNING, id))
        Toast.makeText(this, R.string.download_started, Toast.LENGTH_SHORT).show()
        pool.execute {
            run(id, url, name)
            main.post {
                running.remove(id)
                cancelled.remove(id)
                if (--active == 0) finish()
            }
        }
    }

    private fun run(id: Long, url: String, name: String) {
        var item = DownloadItem(id, name, "", 0, 0, DownloadItem.State.RUNNING, id)
        var target: Files.Target? = null
        // מזהה 1 שמור להתראת השירות עצמו
        val notifyId = (id % (Int.MAX_VALUE - 2)).toInt() + 2
        try {
            val file = Files.create(this, name)
            target = file
            item = item.copy(uri = file.uri.toString())
            DownloadStore.put(this, item)

            var done = 0L
            var total = 0L
            var attempts = 0
            var shown = 0L
            val buffer = ByteArray(64 * 1024)
            while (true) {
                var connection: HttpURLConnection? = null
                try {
                    connection = URL(url).openConnection() as HttpURLConnection
                    connection.connectTimeout = 20_000
                    connection.readTimeout = 30_000
                    // בלי דחיסה, כדי שהגודל וההמשך-מנקודה יהיו מדויקים
                    connection.setRequestProperty("Accept-Encoding", "identity")
                    if (done > 0) connection.setRequestProperty("Range", "bytes=$done-")
                    val code = connection.responseCode
                    if (code != if (done > 0) 206 else 200) throw Fatal("HTTP $code")
                    if (done == 0L) total = connection.getHeaderField("Content-Length")?.toLongOrNull() ?: 0L
                    connection.inputStream.use { input ->
                        while (true) {
                            if (id in cancelled) throw Fatal("cancelled")
                            val read = input.read(buffer)
                            if (read < 0) break
                            try {
                                file.stream.write(buffer, 0, read)
                            } catch (e: IOException) {
                                throw Fatal("write failed")
                            }
                            done += read
                            attempts = 0
                            val now = System.currentTimeMillis()
                            if (now - shown > 700) {
                                shown = now
                                item = item.copy(size = total, done = done)
                                DownloadStore.put(this, item)
                                notify(
                                    notifyId,
                                    builder(name).setOngoing(true)
                                        .setProgress(100, item.percent, total <= 0)
                                        .addAction(0, getString(R.string.cancel), cancelIntent(id, notifyId))
                                        .build()
                                )
                            }
                        }
                    }
                    if (total > 0 && done < total) throw IOException("incomplete")
                    break
                } catch (e: IOException) {
                    if (++attempts > 5 || id in cancelled) throw e
                    Thread.sleep(2000L * attempts)
                } finally {
                    connection?.disconnect()
                }
            }
            file.stream.close()
            Files.publish(this, file.uri)
            item = item.copy(size = done, done = done, state = DownloadItem.State.DONE)
            DownloadStore.put(this, item)

            val open = PendingIntent.getActivity(
                this, notifyId,
                Intent(this, DownloadsActivity::class.java)
                    .putExtra(DownloadsActivity.EXTRA_OPEN, id)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            notify(
                notifyId,
                builder(name).setContentText(getString(R.string.download_done))
                    .setContentIntent(open).setAutoCancel(true).build()
            )
            // כשהאפליקציה פתוחה - פותחים ישר את מסך ההתקנה
            val finished = item
            val installing = finished.isApk && installNow(url, file.uri, name)
            if (!installing) main.post {
                Toast.makeText(applicationContext, R.string.download_done_short, Toast.LENGTH_SHORT).show()
            }
        } catch (e: Exception) {
            runCatching { target?.stream?.close() }
            target?.let { Files.delete(this, it.uri) }
            NotificationManagerCompat.from(this).cancel(notifyId)
            if (id in cancelled) {
                DownloadStore.remove(this, id)
            } else {
                DownloadStore.put(this, item.copy(uri = "", state = DownloadItem.State.FAILED))
                notify(notifyId, builder(name).setContentText(getString(R.string.download_failed)).setAutoCancel(true).build())
                main.post { Toast.makeText(applicationContext, R.string.download_failed, Toast.LENGTH_LONG).show() }
            }
        }
    }

    /** קורא את פרטי החבילה, זוכר אותה לעדכונים, ומתקין אם המשתמש בחר בהתקנה ישירה. */
    private fun installNow(url: String, uri: Uri, name: String): Boolean {
        val copy = File(cacheDir, "install-${System.nanoTime()}.apk")
        return try {
            contentResolver.openInputStream(uri)?.use { input -> copy.outputStream().use { input.copyTo(it) } }
                ?: return false
            val info = Installer.inspect(this, copy) ?: return false
            StoreUpdates.remember(this, url, info.packageName)
            if (!Settings(this).installDirectly || !Installer.allowed(this)) {
                // בלי הרשאה - פותחים כרגיל, מה שמבקש אותה
                if (Settings(this).installDirectly && AppState.inForeground) {
                    main.post { startActivity(Installer.permissionScreen(this).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                }
                false
            } else {
                Installer.install(this, copy, info.packageName, name.removeSuffix(".apk"))
                true
            }
        } catch (e: Exception) {
            // ההתקנה נכשלה - הקובץ שמור ואפשר להתקין מ"ההורדות שלי"
            false
        } finally {
            copy.delete()
        }
    }

    private class Fatal(message: String) : RuntimeException(message)

    private fun builder(title: String): NotificationCompat.Builder =
        NotificationCompat.Builder(this, OgenApp.CHANNEL_DOWNLOADS)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(ContextCompat.getColor(this, R.color.primary))
            .setContentTitle(title)
            .setOnlyAlertOnce(true)

    private fun cancelIntent(id: Long, requestCode: Int): PendingIntent =
        PendingIntent.getService(
            this, requestCode,
            Intent(this, DownloadService::class.java).putExtra(EXTRA_CANCEL, id),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

    private fun notify(id: Int, notification: Notification) {
        try {
            NotificationManagerCompat.from(this).notify(id, notification)
        } catch (e: SecurityException) {
            // המשתמש לא אישר התראות - ההורדה ממשיכה כרגיל
        }
    }

    private fun finish() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        pool.shutdownNow()
        super.onDestroy()
    }

    companion object {
        private const val EXTRA_URL = "url"
        private const val EXTRA_NAME = "name"
        private const val EXTRA_CANCEL = "cancel"
        private const val FOREGROUND_ID = 1
        private val running = ConcurrentHashMap<Long, String>()
        private val cancelled: MutableSet<Long> = java.util.Collections.newSetFromMap(ConcurrentHashMap<Long, Boolean>())

        fun start(context: Context, url: String, name: String) {
            ContextCompat.startForegroundService(
                context,
                Intent(context, DownloadService::class.java).putExtra(EXTRA_URL, url).putExtra(EXTRA_NAME, name)
            )
        }

        fun cancel(context: Context, id: Long) {
            ContextCompat.startForegroundService(
                context,
                Intent(context, DownloadService::class.java).putExtra(EXTRA_CANCEL, id)
            )
        }
    }
}
