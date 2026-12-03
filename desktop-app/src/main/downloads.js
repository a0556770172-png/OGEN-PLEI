// מנהל ההורדות: התקדמות, מהירות, השהיה והמשך, ניסיון חוזר והיסטוריה.
const { app, dialog, shell, Notification } = require("electron");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const urls = require("./urls");

const MAX_HISTORY = 200;

function createDownloads({ session, store, settings, getWindow, onChange, installApk }) {
  const live = new Map(); // id -> DownloadItem
  let lastAppId = null; // האפליקציה שהאתר ביקש עבורה קישור הורדה לאחרונה
  const retryQueue = new Map(); // url -> id של רשומה שמנסים שוב

  // הורדה שנקטעה בסגירת התוכנה
  store.set(store.get().map((d) => (d.state === "progress" || d.state === "paused" ? { ...d, state: "failed" } : d)));

  const list = () => store.get();
  const find = (id) => list().find((d) => d.id === id);
  function update(id, patch, save = true) {
    const record = find(id);
    if (!record) return;
    Object.assign(record, patch);
    if (save) store.set(list());
    publish();
  }

  let pending = null;
  function publish() {
    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      const active = list().filter((d) => live.has(d.id));
      const total = active.reduce((s, d) => s + (d.total || 0), 0);
      const received = active.reduce((s, d) => s + (d.total ? d.received : 0), 0);
      const win = getWindow();
      if (win && !win.isDestroyed()) {
        if (!active.length) win.setProgressBar(-1);
        else {
          const paused = active.every((d) => d.state === "paused");
          win.setProgressBar(total ? received / total : 2, { mode: paused ? "paused" : "normal" });
        }
      }
      onChange(snapshot());
    }, 200);
  }

  function snapshot() {
    return list().map((d) => ({
      ...d,
      canResume: live.get(d.id)?.canResume() ?? false,
      missing: d.state === "done" && !fs.existsSync(d.path)
    }));
  }

  function uniquePath(dir, name) {
    const ext = path.extname(name);
    const stem = name.slice(0, name.length - ext.length);
    const taken = new Set(list().filter((d) => live.has(d.id)).map((d) => d.path.toLowerCase()));
    let candidate = path.join(dir, name);
    for (let i = 2; fs.existsSync(candidate) || taken.has(candidate.toLowerCase()); i++) {
      candidate = path.join(dir, `${stem} (${i})${ext}`);
    }
    return candidate;
  }

  // זוכרים איזו אפליקציה מורדת, כדי שאפשר יהיה לבקש קישור חדש כשהישן פג
  session.webRequest.onCompleted({ urls: [`${urls.BASE}/api/download/*`] }, (details) => {
    const match = details.url.match(/\/api\/download\/([0-9a-f-]{36})/i);
    if (match && details.method === "POST" && details.statusCode === 200) lastAppId = { id: match[1], at: Date.now() };
  });

  session.on("will-download", (_event, item) => {
    const chain = item.getURLChain();
    const url = chain[0] || item.getURL();
    // קבצים מקומיים שהאתר יוצר (blob/data) - חלון "שמירה בשם" רגיל
    if (!/^https:/i.test(url)) return;

    const name = urls.safeFileName(urls.isFileDownload(url) ? urls.fileNameFromUrl(url) : item.getFilename());
    const dir = settings.get().downloadDir || app.getPath("downloads");
    const retryId = retryQueue.get(url);
    retryQueue.delete(url);

    const savePath = uniquePath(dir, name);
    if (settings.get().askWhereToSave) item.setSaveDialogOptions({ defaultPath: savePath });
    else item.setSavePath(savePath);

    const record = {
      id: retryId || crypto.randomUUID(),
      name,
      url,
      path: savePath,
      appId: lastAppId && Date.now() - lastAppId.at < 30_000 ? lastAppId.id : retryId ? find(retryId)?.appId ?? null : null,
      total: item.getTotalBytes(),
      received: 0,
      speed: 0,
      state: "progress",
      startedAt: Date.now()
    };
    lastAppId = null;
    store.set([record, ...list().filter((d) => d.id !== record.id)].slice(0, MAX_HISTORY));
    live.set(record.id, item);
    publish();
    onChange(snapshot(), { started: record });

    let lastBytes = 0;
    let lastTime = Date.now();
    item.on("updated", (_e, state) => {
      const now = Date.now();
      const received = item.getReceivedBytes();
      const patch = {
        received,
        total: item.getTotalBytes(),
        path: item.getSavePath() || record.path,
        state: state === "interrupted" ? "interrupted" : item.isPaused() ? "paused" : "progress"
      };
      if (patch.path) patch.name = path.basename(patch.path);
      if (now - lastTime >= 700) {
        const speed = (received - lastBytes) / ((now - lastTime) / 1000);
        patch.speed = Math.max(0, record.speed ? record.speed * 0.6 + speed * 0.4 : speed);
        lastBytes = received;
        lastTime = now;
      }
      update(record.id, patch, false);
    });

    item.once("done", (_e, state) => {
      live.delete(record.id);
      const finalPath = item.getSavePath() || record.path;
      // ביטול בחלון "שמירה בשם" - לא משאירים רשומה
      if (state === "cancelled" && !finalPath) return remove(record.id);
      update(record.id, {
        state: state === "completed" ? "done" : state === "cancelled" ? "cancelled" : "failed",
        received: item.getReceivedBytes(),
        path: finalPath,
        name: path.basename(finalPath),
        speed: 0,
        finishedAt: Date.now()
      });
      // התקנה אוטומטית של אפליקציית אנדרואיד שהורדה מהחנות (הגדרה בתוכנה)
      const autoInstall = state === "completed" && settings.get().autoInstallApk && record.appId && /\.apk$/i.test(finalPath);
      if (autoInstall) installApk(finalPath);
      if (!autoInstall && state !== "cancelled" && Notification.isSupported() && settings.get().notifications) {
        const done = state === "completed";
        const note = new Notification({
          title: done ? "ההורדה הושלמה" : "ההורדה נכשלה",
          body: path.basename(finalPath)
        });
        note.on("click", () => (done ? showInFolder(record.id) : getWindow()?.show()));
        note.show();
      }
    });
  });

  function remove(id) {
    live.get(id)?.cancel();
    store.set(list().filter((d) => d.id !== id));
    publish();
  }

  function showInFolder(id) {
    const d = find(id);
    if (!d) return;
    if (fs.existsSync(d.path)) shell.showItemInFolder(d.path);
    else shell.openPath(path.dirname(d.path));
  }

  async function open(id) {
    const d = find(id);
    if (!d || d.state !== "done") return;
    if (!fs.existsSync(d.path)) return publish();
    const win = getWindow();
    if (/\.apk$/i.test(d.path)) return installApk(d.path);
    if (/\.(xapk|apks|apkm)$/i.test(d.path)) {
      await dialog.showMessageBox(win, {
        type: "info",
        message: "אפליקציה בפורמט מפוצל",
        detail: "התוכנה מתקינה כרגע רק קובצי APK רגילים. חפשו בחנות גרסה כקובץ APK מלא.",
        buttons: ["הצג בתיקייה"]
      });
      return showInFolder(id);
    }
    if (urls.isRunnable(d.path)) {
      const { response } = await dialog.showMessageBox(win, {
        type: "warning",
        message: `להפעיל את "${d.name}"?`,
        detail: "הקובץ יכול לבצע שינויים במחשב. הפעילו רק אם אתם סומכים על מה שהורדתם.",
        buttons: ["הפעל", "ביטול"],
        defaultId: 1,
        cancelId: 1
      });
      if (response !== 0) return;
    }
    const error = await shell.openPath(d.path);
    if (error) showInFolder(id);
  }

  async function retry(id) {
    const d = find(id);
    if (!d) return;
    const item = live.get(id);
    if (item?.canResume()) {
      item.resume();
      return update(id, { state: "progress" });
    }
    item?.cancel();
    let url = d.url;
    if (d.appId) {
      // קישור ההורדה של האתר תקף לזמן קצר - מבקשים חדש
      try {
        const res = await session.fetch(`${urls.BASE}/api/download/${d.appId}`, { method: "POST" });
        const json = await res.json();
        if (!res.ok || !urls.isFileDownload(json.url)) throw new Error(json.error || "ההורדה אינה זמינה");
        url = json.url;
      } catch (e) {
        return update(id, { state: "failed", error: e.message });
      }
    }
    lastAppId = null;
    retryQueue.set(url, id);
    session.downloadURL(url);
  }

  return {
    snapshot,
    activeCount: () => live.size,
    action(type, id) {
      const item = live.get(id);
      if (type === "pause" && item) {
        item.pause();
        update(id, { state: "paused", speed: 0 });
      } else if (type === "resume" && item) {
        item.resume();
        update(id, { state: "progress" });
      } else if (type === "cancel" && item) item.cancel();
      else if (type === "retry") retry(id);
      else if (type === "open") open(id);
      else if (type === "folder") showInFolder(id);
      else if (type === "remove") remove(id);
      else if (type === "clear") {
        store.set(list().filter((d) => live.has(d.id)));
        publish();
      }
    }
  };
}

module.exports = { createDownloads };
