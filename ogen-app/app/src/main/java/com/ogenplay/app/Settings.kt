package com.ogenplay.app

import android.app.AlertDialog
import android.content.Context
import android.content.SharedPreferences

/** הבחירות של המשתמש. */
class Settings(context: Context) {
    private val prefs: SharedPreferences = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    /** true - אפליקציה שמורידים מהחנות מותקנת מיד; false - רק נשמר הקובץ. */
    var installDirectly: Boolean
        get() = prefs.getBoolean("install_directly", true)
        set(value) = prefs.edit().putBoolean("install_directly", value).apply()

    /** עדכון אוטומטי לאפליקציות שהותקנו מהחנות; אחרת רק התראה. */
    var autoUpdateApps: Boolean
        get() = prefs.getBoolean("auto_update_apps", false)
        set(value) = prefs.edit().putBoolean("auto_update_apps", value).apply()

    /** עדכון אוטומטי לאפליקציית עוגן פליי עצמה. */
    var autoUpdateSelf: Boolean
        get() = prefs.getBoolean("auto_update_self", true)
        set(value) = prefs.edit().putBoolean("auto_update_self", value).apply()

    var wifiOnly: Boolean
        get() = prefs.getBoolean("wifi_only", true)
        set(value) = prefs.edit().putBoolean("wifi_only", value).apply()

    var filter: Filter?
        get() = Filter.values().firstOrNull { it.name == prefs.getString("filter", null) }
        set(value) = prefs.edit().putString("filter", value?.name).apply()
}

/**
 * סוג הסינון שהמשתמש בחר. bundled - תעודת האבטחה שלו כבר בתוך האפליקציה
 * (ראו res/xml/network_security_config.xml); אחרת היא צריכה להיות מותקנת במכשיר.
 */
enum class Filter(val label: Int, val bundled: Boolean) {
    NETFREE(R.string.filter_netfree, true),
    NETSPARK(R.string.filter_netspark, true),
    ETROG(R.string.filter_etrog, false),
    RIMON(R.string.filter_rimon, false),
    OTHER(R.string.filter_other, false),
    NONE(R.string.filter_none, true);

    companion object {
        fun choose(context: Context, cancelable: Boolean, onChosen: (Filter) -> Unit) {
            val settings = Settings(context)
            val all = values()
            AlertDialog.Builder(context)
                .setTitle(R.string.filter_title)
                .setSingleChoiceItems(
                    all.map { context.getString(it.label) }.toTypedArray(),
                    settings.filter?.ordinal ?: -1
                ) { dialog, index ->
                    val chosen = all[index]
                    settings.filter = chosen
                    dialog.dismiss()
                    if (!chosen.bundled) {
                        AlertDialog.Builder(context)
                            .setMessage(R.string.filter_needs_certificate)
                            .setPositiveButton(R.string.ok, null)
                            .show()
                    }
                    onChosen(chosen)
                }
                .setCancelable(cancelable)
                .show()
        }
    }
}
