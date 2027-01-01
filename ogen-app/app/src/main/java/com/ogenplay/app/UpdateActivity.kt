package com.ogenplay.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.ogenplay.app.databinding.ActivityUpdateBinding
import kotlin.concurrent.thread

/** מסך עדכון חובה: כל עוד קיימת גרסה חדשה, אי אפשר להמשיך להשתמש באפליקציה. */
class UpdateActivity : AppCompatActivity() {

    private lateinit var ui: ActivityUpdateBinding
    private var working = false
    private var waitingForPermission = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ui = ActivityUpdateBinding.inflate(layoutInflater)
        setContentView(ui.root)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(ui.root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        ui.update.setOnClickListener { start() }
        ui.browser.setOnClickListener { openInBrowser() }
        // "חזרה" יוצאת מהאפליקציה, לא עוקפת את העדכון
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                moveTaskToBack(true)
            }
        })
    }

    override fun onResume() {
        super.onResume()
        if (Updater.pending(this) == null) {
            finish()
            return
        }
        ui.notes.text = Updater.pending(this)?.notes.orEmpty()
        ui.notes.visibility = if (ui.notes.text.isEmpty()) View.GONE else View.VISIBLE
        if (waitingForPermission && Installer.allowed(this)) start()
        waitingForPermission = false
        // אם הגרסה פורסמה מחדש או בוטלה בינתיים - מתעדכנים
        val context = applicationContext
        thread {
            Updater.check(context)
            if (Updater.pending(context) == null) runOnUiThread { finish() }
        }
    }

    private fun start() {
        val update = Updater.pending(this) ?: return finish()
        if (working) return
        if (!Installer.allowed(this)) {
            waitingForPermission = true
            Toast.makeText(this, R.string.need_install_update, Toast.LENGTH_LONG).show()
            runCatching { startActivity(Installer.permissionScreen(this)) }
            return
        }
        busy(true)
        val context = applicationContext
        thread {
            val ok = runCatching { Updater.downloadAndInstall(context, update) }.isSuccess
            runOnUiThread {
                busy(false)
                if (!ok) Toast.makeText(this, R.string.update_failed_now, Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun busy(value: Boolean) {
        working = value
        ui.update.isEnabled = !value
        ui.update.setText(if (value) R.string.update_downloading else R.string.update_now)
        ui.progress.visibility = if (value) View.VISIBLE else View.INVISIBLE
    }

    /** גיבוי למקרה שההתקנה מתוך האפליקציה נכשלת. */
    private fun openInBrowser() {
        val update = Updater.pending(this) ?: return
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(update.apk)).addCategory(Intent.CATEGORY_BROWSABLE)
        // הבורר מכוון לדפדפן, אחרת קישור לאתר נפתח שוב באפליקציה עצמה
        intent.selector = Intent(Intent.ACTION_VIEW, Uri.parse("http://example.com"))
            .addCategory(Intent.CATEGORY_BROWSABLE)
        runCatching { startActivity(intent) }
            .onFailure { Toast.makeText(this, R.string.no_app_to_open, Toast.LENGTH_LONG).show() }
    }
}
