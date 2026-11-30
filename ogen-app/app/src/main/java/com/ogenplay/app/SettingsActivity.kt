package com.ogenplay.app

import android.os.Bundle
import android.widget.CompoundButton
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.ogenplay.app.databinding.ActivitySettingsBinding
import kotlin.concurrent.thread

class SettingsActivity : AppCompatActivity() {

    private lateinit var ui: ActivitySettingsBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ui = ActivitySettingsBinding.inflate(layoutInflater)
        setContentView(ui.root)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(ui.root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        ui.toolbar.setNavigationOnClickListener { finish() }

        val settings = Settings(this)
        ui.modeGroup.check(if (settings.installDirectly) R.id.modeInstall else R.id.modeFile)
        ui.modeGroup.setOnCheckedChangeListener { _, id ->
            settings.installDirectly = id == R.id.modeInstall
            if (settings.installDirectly) askInstallPermission()
        }
        bind(ui.autoApps, settings.autoUpdateApps) {
            settings.autoUpdateApps = it
            if (it) askInstallPermission()
        }
        bind(ui.autoSelf, settings.autoUpdateSelf) { settings.autoUpdateSelf = it }
        bind(ui.wifiOnly, settings.wifiOnly) { settings.wifiOnly = it }

        showFilter()
        ui.filter.setOnClickListener { Filter.choose(this, true) { showFilter() } }
        ui.checkNow.setOnClickListener { checkNow() }
        ui.version.text = getString(R.string.version_line, BuildConfig.VERSION_NAME)
    }

    private fun bind(view: CompoundButton, value: Boolean, save: (Boolean) -> Unit) {
        view.isChecked = value
        view.setOnCheckedChangeListener { _, checked -> save(checked) }
    }

    private fun showFilter() {
        val filter = Settings(this).filter
        ui.filter.text = getString(R.string.filter_line, getString(filter?.label ?: R.string.filter_unset))
    }

    private fun askInstallPermission() {
        if (Installer.allowed(this)) return
        Toast.makeText(this, R.string.need_install_update, Toast.LENGTH_LONG).show()
        runCatching { startActivity(Installer.permissionScreen(this)) }
    }

    private fun checkNow() {
        ui.checkNow.isEnabled = false
        toast(R.string.checking)
        val context = applicationContext
        thread {
            val result = runCatching {
                val self = Updater.check()
                if (self != null) {
                    Updater.downloadAndInstall(context, self)
                    R.string.update_downloading
                } else if (StoreUpdates.run(context) > 0) {
                    R.string.updates_found
                } else {
                    R.string.up_to_date
                }
            }.getOrDefault(R.string.update_failed)
            runOnUiThread {
                ui.checkNow.isEnabled = true
                toast(result)
            }
        }
    }

    private fun toast(message: Int) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

    override fun onResume() {
        super.onResume()
        AppState.inForeground = true
    }

    override fun onPause() {
        AppState.inForeground = false
        super.onPause()
    }
}
