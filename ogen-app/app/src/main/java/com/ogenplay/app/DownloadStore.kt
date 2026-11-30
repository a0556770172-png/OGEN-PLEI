package com.ogenplay.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class DownloadItem(
    val id: Long,
    val name: String,
    val uri: String,
    val size: Long,
    val done: Long,
    val state: State,
    val time: Long
) {
    enum class State { RUNNING, DONE, FAILED }

    val percent: Int get() = if (size > 0) (done * 100 / size).toInt().coerceIn(0, 100) else 0
    val isApk: Boolean get() = name.endsWith(".apk", ignoreCase = true)
}

/** רשימת ההורדות, נשמרת במכשיר. */
object DownloadStore {
    private const val FILE = "downloads"
    private const val KEY = "items"

    @Synchronized
    fun all(context: Context): List<DownloadItem> {
        val raw = context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, null) ?: return emptyList()
        val array = runCatching { JSONArray(raw) }.getOrNull() ?: return emptyList()
        return (0 until array.length()).map { i ->
            val o = array.getJSONObject(i)
            DownloadItem(
                o.getLong("id"), o.getString("name"), o.getString("uri"), o.getLong("size"), o.getLong("done"),
                DownloadItem.State.valueOf(o.getString("state")), o.getLong("time")
            )
        }
    }

    @Synchronized
    fun put(context: Context, item: DownloadItem) {
        val items = all(context).toMutableList()
        val index = items.indexOfFirst { it.id == item.id }
        if (index >= 0) items[index] = item else items.add(0, item)
        save(context, items)
    }

    @Synchronized
    fun remove(context: Context, id: Long) = save(context, all(context).filterNot { it.id == id })

    /** הורדות שנקטעו כי המערכת סגרה את האפליקציה - מסומנות ככושלות. */
    @Synchronized
    fun failStale(context: Context) {
        val items = all(context)
        if (items.none { it.state == DownloadItem.State.RUNNING }) return
        save(context, items.map {
            if (it.state != DownloadItem.State.RUNNING) it else {
                if (it.uri.isNotEmpty()) Files.delete(context, android.net.Uri.parse(it.uri))
                it.copy(uri = "", state = DownloadItem.State.FAILED)
            }
        })
    }

    private fun save(context: Context, items: List<DownloadItem>) {
        val array = JSONArray()
        items.take(100).forEach {
            array.put(
                JSONObject().put("id", it.id).put("name", it.name).put("uri", it.uri).put("size", it.size)
                    .put("done", it.done).put("state", it.state.name).put("time", it.time)
            )
        }
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(KEY, array.toString()).apply()
    }
}
