// עדכון עצמי מהגרסאות שמתפרסמות בגיטהאב (ראו build.publish ב-package.json).
const { app } = require("electron");
const { autoUpdater } = require("electron-updater");

const INTERVAL = 2 * 60 * 60_000;

function createUpdater({ onChange, canInstallSilently, beforeInstall }) {
  let status = { state: "idle", version: app.getVersion(), next: null, percent: 0, error: null };
  const set = (patch) => {
    status = { ...status, ...patch };
    onChange(status);
  };
  // בפיתוח אפשר לבדוק את העדכון מול שרת מקומי
  const devFeed = !app.isPackaged ? process.env.OGEN_UPDATE_URL : null;
  const enabled = app.isPackaged || !!devFeed;
  if (devFeed) {
    autoUpdater.forceDevUpdateConfig = true;
    autoUpdater.setFeedURL({ provider: "generic", url: devFeed, useMultipleRangeRequest: false });
  }

  autoUpdater.autoDownload = true;
  // בבדיקה מול שרת מקומי רק מורידים, לא מתקינים על המחשב
  autoUpdater.autoInstallOnAppQuit = !devFeed;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = { info() {}, warn() {}, debug() {}, error: (m) => console.error("[updater]", m) };

  autoUpdater.on("checking-for-update", () => status.state !== "ready" && set({ state: "checking", error: null }));
  autoUpdater.on("update-not-available", () => set({ state: "latest", checkedAt: Date.now() }));
  autoUpdater.on("update-available", (info) => set({ state: "downloading", next: info.version, percent: 0 }));
  autoUpdater.on("download-progress", (p) => set({ state: "downloading", percent: Math.round(p.percent) }));
  autoUpdater.on("update-downloaded", (info) => {
    set({ state: "ready", next: info.version, percent: 100 });
    installIfIdle();
  });
  autoUpdater.on("error", (e) => {
    if (status.state !== "ready") set({ state: "error", error: String(e.message || e).split("\n")[0].slice(0, 200) });
  });

  function check() {
    if (!enabled) return set({ state: "disabled" });
    if (status.state === "downloading" || status.state === "ready") return;
    autoUpdater.checkForUpdates().catch(() => {});
  }

  function install(silent = false) {
    if (status.state !== "ready") return;
    beforeInstall(silent);
    autoUpdater.quitAndInstall(silent, true);
  }

  /** כשהתוכנה מוסתרת ואין הורדות פעילות - מתקינים לבד בלי להפריע. */
  function installIfIdle() {
    if (app.isPackaged && status.state === "ready" && canInstallSilently()) install(true);
  }

  return {
    start() {
      setTimeout(check, 4000);
      setInterval(check, INTERVAL);
      setInterval(installIfIdle, 5 * 60_000);
    },
    check,
    install: () => install(false),
    installIfIdle,
    get: () => status
  };
}

module.exports = { createUpdater };
