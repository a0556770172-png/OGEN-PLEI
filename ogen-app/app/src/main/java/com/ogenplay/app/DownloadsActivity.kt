package com.ogenplay.app

import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.format.DateUtils
import android.text.format.Formatter
import android.view.LayoutInflater
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.ogenplay.app.databinding.ActivityDownloadsBinding
import com.ogenplay.app.databinding.ItemDownloadBinding

/** מסך "ההורדות שלי" - עובד גם בלי אינטרנט. */
class DownloadsActivity : AppCompatActivity() {

    private lateinit var ui: ActivityDownloadsBinding
    private val adapter = Adapter()
    private val handler = Handler(Looper.getMainLooper())
    private val refresh = object : Runnable {
        override fun run() {
            val items = DownloadStore.all(this@DownloadsActivity)
            adapter.submitList(items)
            ui.empty.visibility = if (items.isEmpty()) View.VISIBLE else View.GONE
            handler.postDelayed(this, 700)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ui = ActivityDownloadsBinding.inflate(layoutInflater)
        setContentView(ui.root)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(ui.root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        ui.toolbar.setNavigationOnClickListener { finish() }
        ui.toolbar.menu.add(R.string.settings).apply {
            setIcon(R.drawable.ic_settings)
            setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS)
            setOnMenuItemClickListener {
                startActivity(Intent(this@DownloadsActivity, SettingsActivity::class.java))
                true
            }
        }
        ui.list.layoutManager = LinearLayoutManager(this)
        ui.list.adapter = adapter
        ui.list.itemAnimator = null
        if (savedInstanceState == null) openRequested(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openRequested(intent)
    }

    private fun openRequested(intent: Intent) {
        val id = intent.getLongExtra(EXTRA_OPEN, 0L)
        DownloadStore.all(this).firstOrNull { it.id == id }?.let { Files.open(this, it) }
    }

    override fun onResume() {
        super.onResume()
        AppState.inForeground = true
        handler.post(refresh)
    }

    override fun onPause() {
        AppState.inForeground = false
        handler.removeCallbacks(refresh)
        super.onPause()
    }

    private fun confirmDelete(item: DownloadItem) {
        AlertDialog.Builder(this)
            .setTitle(item.name)
            .setMessage(R.string.delete_confirm)
            .setPositiveButton(R.string.delete) { _, _ ->
                if (item.uri.isNotEmpty()) Files.delete(this, Uri.parse(item.uri))
                DownloadStore.remove(this, item.id)
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun share(item: DownloadItem) {
        val send = Intent(Intent.ACTION_SEND)
            .setType(Files.mimeOf(item.name))
            .putExtra(Intent.EXTRA_STREAM, Uri.parse(item.uri))
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        startActivity(Intent.createChooser(send, getString(R.string.share)))
    }

    private class Holder(val row: ItemDownloadBinding) : RecyclerView.ViewHolder(row.root)

    private object Diff : DiffUtil.ItemCallback<DownloadItem>() {
        override fun areItemsTheSame(oldItem: DownloadItem, newItem: DownloadItem) = oldItem.id == newItem.id
        override fun areContentsTheSame(oldItem: DownloadItem, newItem: DownloadItem) = oldItem == newItem
    }

    private inner class Adapter : ListAdapter<DownloadItem, Holder>(Diff) {
        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
            Holder(ItemDownloadBinding.inflate(LayoutInflater.from(parent.context), parent, false))

        override fun onBindViewHolder(holder: Holder, position: Int) {
            val item = getItem(position)
            val row = holder.row
            val context = this@DownloadsActivity
            val running = item.state == DownloadItem.State.RUNNING
            val done = item.state == DownloadItem.State.DONE
            row.name.text = item.name
            row.info.text = when (item.state) {
                DownloadItem.State.RUNNING ->
                    "${getString(R.string.downloading)} ${Formatter.formatShortFileSize(context, item.done)}"
                DownloadItem.State.FAILED -> getString(R.string.download_failed_retry)
                DownloadItem.State.DONE ->
                    "${Formatter.formatShortFileSize(context, item.size)} · ${DateUtils.getRelativeTimeSpanString(item.time)}"
            }
            row.bar.visibility = if (running) View.VISIBLE else View.GONE
            row.bar.isIndeterminate = item.size <= 0
            row.bar.progress = item.percent
            row.primary.visibility = if (done) View.VISIBLE else View.GONE
            row.share.visibility = if (done) View.VISIBLE else View.GONE
            row.primary.setText(if (item.isApk) R.string.install else R.string.open)
            row.primary.setOnClickListener { Files.open(context, item) }
            row.share.setOnClickListener { share(item) }
            row.delete.setText(if (running) R.string.cancel else R.string.delete)
            row.delete.setOnClickListener {
                if (running) DownloadService.cancel(context, item.id) else confirmDelete(item)
            }
        }
    }

    companion object {
        const val EXTRA_OPEN = "open"
    }
}
