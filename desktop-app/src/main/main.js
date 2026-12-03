const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, screen, session, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const urls = require("./urls");
const identity = require("./identity");
const { createStore } = require("./store");
const { createTabs } = require("./tabs");
const { createDownloads } = require("./downloads");
const { createWatcher } = require("./watcher");
const { createUpdater } = require("./updater");
const { createReporter } = require("./report");
const { createAndroid, isApkPath } = require("./android");
const { shortcut } = require("./menu");

const ICON = path.join(__dirname, "..", "..", "assets", "icon.png");
const UI = path.join(__dirname, "..", "ui", "index.html");
const PARTITION = "persist:ogenplay";
const OVERLAY_HEIGHT = 55;

app.setName("OgenPlay");
if (!app.isPackaged && process.env.OGEN_USER_DATA) app.setPath("userData", process.env.OGEN_USER_DATA);
// להרצת פיתוח מזהה נפרד: קיצור דרך שהיא יוצרת עם המזהה של התוכנה המותקנת מחליף את הסמל שלה
// בשורת המשימות בסמל של Electron
app.setAppUserModelId(app.isPackaged ? "com.ogenplay.desktop" : "com.ogenplay.desktop.dev");
app.userAgentFallback = identity.makeUserAgent(app.userAgentFallback, app.getVersion());
Menu.setApplicationMenu(null);

const deepLinkFrom = (argv) => argv.find((a) => a.startsWith(`${urls.PROTOCOL}://`));
// קובץ APK שנפתח בלחיצה כפולה מווינדוס (השיוך נרשם בהתקנה)
const apkFrom = (argv) => argv.slice(1).find((a) => isApkPath(a) && fs.existsSync(a));

let window = null;
let tray = null;
let tabs, downloads, watcher, updater, settings, state, android;
let quitting = false;
let pendingLink = deepLinkFrom(process.argv);
let pendingApk = apkFrom(process.argv);
let theme = { light: false, bg: "#0a0b10", surface: "#12141c" };
let account = null;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", (_e, argv) => {
    showWindow();
    handleDeepLink(deepLinkFrom(argv));
    const apk = apkFrom(argv);
    if (apk && android) android.installApk(apk);
  });
  app.whenReady().then(start).catch((e) => {
    dialog.showErrorBox("עוגן פליי לא הצליח להיפתח", String(e?.message || e));
    app.exit(1);
  });
}

function send(channel, payload) {
  if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
}

function showWindow() {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function handleDeepLink(link) {
  const url = link && urls.fromDeepLink(link);
  if (url && tabs) tabs.open(url);
}

function openPath(sitePath) {
  showWindow();
  send("app:command", { type: "close-overlays" });
  tabs.open(urls.BASE + (urls.sitePath(sitePath) || "/"));
}

async function setIdentity(ses) {
  const secret = require("./generated/secret")();
  await ses.cookies.set(identity.makeCookie(secret));
}

function setUpSession() {
  const ses = session.fromPartition(PARTITION);
  ses.setUserAgent(app.userAgentFallback, "he-IL,he,en-US,en");
  const allowed = new Set(["clipboard-sanitized-write", "fullscreen"]);
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(allowed.has(permission) && urls.isSite(details.requestingUrl || wc.getURL()));
  });
  ses.setPermissionCheckHandler((_wc, permission, origin) => allowed.has(permission) && urls.isSite(origin));
  return ses;
}

function windowBounds() {
  const saved = state.get().bounds;
  const fallback = { width: 1280, height: 820 };
  if (!saved) return fallback;
  // אם המסך שבו החלון היה כבר לא מחובר - פותחים במרכז
  const visible = screen.getAllDisplays().some(({ workArea: a }) =>
    saved.x < a.x + a.width - 80 && saved.x + saved.width > a.x + 80 && saved.y >= a.y - 10 && saved.y < a.y + a.height - 80
  );
  return visible ? saved : { width: saved.width, height: saved.height };
}

function createWindow(hidden) {
  window = new BrowserWindow({
    ...windowBounds(),
    minWidth: 760,
    minHeight: 520,
    show: false,
    title: "עוגן פליי",
    icon: ICON,
    backgroundColor: theme.bg,
    titleBarStyle: "hidden",
    titleBarOverlay: { color: theme.surface, symbolColor: "#e5e7eb", height: OVERLAY_HEIGHT },
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "shell.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  const wc = window.webContents;
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.on("will-navigate", (e) => e.preventDefault());
  wc.on("before-input-event", (event, input) => onShortcut(event, input));

  window.once("ready-to-show", () => {
    if (hidden) return;
    if (state.get().maximized) window.maximize();
    window.show();
  });
  const saveBounds = () => state.set({ bounds: window.getNormalBounds(), maximized: window.isMaximized() });
  window.on("resized", saveBounds);
  window.on("moved", saveBounds);
  window.on("maximize", saveBounds);
  window.on("unmaximize", saveBounds);
  window.on("resize", () => tabs?.relayout());
  window.on("focus", () => watcher?.check());
  window.on("hide", () => setTimeout(() => updater?.installIfIdle(), 60_000));
  window.on("close", (event) => {
    if (quitting) return;
    saveBounds();
    event.preventDefault();
    if (settings.get().closeToTray) {
      window.hide();
      if (!state.get().trayHintShown) {
        state.set({ trayHintShown: true });
        tray?.displayBalloon({
          icon: ICON,
          title: "עוגן פליי ממשיך לפעול",
          content: "התראות והורדות ממשיכות ברקע. ליציאה מלאה: לחצן ימני על הסמל ליד השעון."
        });
      }
    } else quit();
  });
  window.loadFile(UI);
}

async function quit() {
  const count = downloads?.activeCount() || 0;
  if (count) {
    showWindow();
    const { response } = await dialog.showMessageBox(window, {
      type: "warning",
      message: count === 1 ? "יש הורדה פעילה" : `יש ${count} הורדות פעילות`,
      detail: "יציאה תעצור אותן.",
      buttons: ["להישאר", "לצאת בכל זאת"],
      defaultId: 0,
      cancelId: 0
    });
    if (response !== 1) return;
  }
  quitting = true;
  app.quit();
}

function trayMenu() {
  const info = watcher?.get() || {};
  const items = [
    { label: "פתח את עוגן פליי", click: showWindow },
    { type: "separator" },
    { label: "חנות", click: () => openPath("/") },
    { label: "פורום", click: () => openPath("/forum") },
    { label: info.messages ? `הודעות (${info.messages})` : "הודעות", click: () => openPath("/messages") },
    { label: info.notifications ? `התראות (${info.notifications})` : "התראות", click: () => openPath("/notifications") },
    { label: "ההורדות שלי", click: () => (showWindow(), send("app:command", { type: "panel", name: "downloads" })) },
    { label: "אפליקציות אנדרואיד", click: () => (showWindow(), send("app:command", { type: "panel", name: "android" })) },
    { type: "separator" },
    { label: "בדוק אם יש עדכון", click: () => updater.check() }
  ];
  if (updater?.get().state === "ready") items.push({ label: "הפעל מחדש ועדכן", click: () => updater.install() });
  items.push({ type: "separator" }, { label: "יציאה", click: quit });
  return Menu.buildFromTemplate(items);
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 32, height: 32, quality: "best" }));
  tray.setToolTip("עוגן פליי");
  tray.on("click", showWindow);
  tray.on("right-click", () => tray.popUpContextMenu(trayMenu()));
}

function applyLoginItem() {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: settings.get().startWithWindows, args: ["--hidden"] });
}

function changeZoom(step) {
  const steps = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
  const current = settings.get().zoom;
  let index = steps.findIndex((s) => s >= current - 0.001);
  if (index < 0) index = steps.length - 1;
  const zoom = step === 0 ? 1 : steps[Math.max(0, Math.min(steps.length - 1, index + step))];
  settings.set({ zoom });
  tabs.setZoom(zoom);
  sendSettings();
  send("app:command", { type: "zoom", zoom });
}

const sendSettings = () => send("app:settings", { ...settings.get(), defaultDownloadDir: app.getPath("downloads") });

function command(name, arg) {
  const wc = tabs.active()?.view.webContents;
  switch (name) {
    case "new-tab": return tabs.create();
    case "close-tab": return tabs.close(arg);
    case "select-tab": return tabs.select(arg);
    case "select-index": return tabs.selectIndex(arg);
    case "cycle-tab": return tabs.cycle(arg);
    case "back": return wc?.navigationHistory.canGoBack() && wc.navigationHistory.goBack();
    case "forward": return wc?.navigationHistory.canGoForward() && wc.navigationHistory.goForward();
    case "reload": return tabs.active()?.error ? tabs.retry() : wc?.reload();
    case "hard-reload": return wc?.reloadIgnoringCache();
    case "stop": return wc?.stop();
    case "retry": return tabs.retry();
    case "home": return openPath("/");
    case "open": return openPath(arg);
    case "search": return search(String(arg || ""));
    case "zoom": return changeZoom(arg);
    case "fullscreen": return window.setFullScreen(!window.isFullScreen());
    case "copy-link": return wc && require("electron").clipboard.writeText(wc.getURL());
    case "open-browser": return wc && urls.isSite(wc.getURL()) && shell.openExternal(wc.getURL());
    case "check-update": return updater.check();
    case "install-update": return updater.install();
    case "quit": return quit();
  }
}

/** חיפוש בחנות: פותחים את דף הבית וממלאים את תיבת החיפוש של האתר. */
function search(text) {
  const query = text.trim().slice(0, 60);
  const tab = tabs.active();
  if (!query || !tab) return;
  const wc = tab.view.webContents;
  const fill = () => wc.send("site:search", query);
  if (!tab.error && urls.isSite(wc.getURL()) && new URL(wc.getURL()).pathname === "/") fill();
  else {
    wc.once("did-finish-load", fill);
    tabs.open(urls.BASE + "/");
  }
}

function onShortcut(event, input, forced) {
  const found = forced || shortcut(input);
  if (!found) return;
  const [name, arg] = found;
  if (name === "escape") {
    // Escape שייך לאתר, אלא אם חלון של התוכנה פתוח
    send("app:command", { type: "escape" });
    return;
  }
  event?.preventDefault();
  if (name === "palette" || name === "find" || name === "panel") {
    window.webContents.focus();
    send("app:command", { type: name, name: arg });
  } else command(name, arg);
}

function applyTheme(next) {
  const color = (v, fallback) => (/^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
  theme = {
    light: !!next.light,
    bg: color(next.bg, theme.bg),
    surface: color(next.surface, theme.surface),
    surface2: color(next.surface2, "#191c27"),
    border: color(next.border, "#242838"),
    primary: color(next.primary, "#7c5cff")
  };
  window.setBackgroundColor(theme.bg);
  window.setTitleBarOverlay({ color: theme.surface, symbolColor: theme.light ? "#1f2937" : "#e5e7eb", height: OVERLAY_HEIGHT });
  tabs.setBackground(theme.bg);
  send("app:theme", theme);
}

function setUpIpc() {
  const uiUrl = pathToFileURL(UI).href;
  // רק מסך התוכנה עצמו רשאי לשלוט בה; דפי האתר מקבלים ערוצים מצומצמים בלבד
  const fromShell = (e) => e.sender === window?.webContents && e.senderFrame?.url === uiUrl;
  const fromSite = (e) => !!tabs.byContents(e.sender) && urls.isSite(e.senderFrame?.url || "");
  const on = (channel, guard, fn) => ipcMain.on(channel, (e, ...args) => guard(e) && fn(e, ...args));

  on("shell:ready", fromShell, () => {
    send("app:theme", theme);
    send("app:tabs", tabs.state());
    send("app:downloads", { list: downloads.snapshot() });
    send("app:watch", watcher.get());
    send("app:update", updater.get());
    send("app:android", android.get());
    android.refresh().catch(() => {});
    if (account) send("app:account", account);
    sendSettings();
  });
  on("shell:command", fromShell, (_e, name, arg) => command(name, arg));
  on("shell:layout", fromShell, (_e, rect, covered) => {
    const n = (v) => Math.max(0, Math.round(Number(v) || 0));
    tabs.setLayout({ x: n(rect?.x), y: n(rect?.y), width: n(rect?.width), height: n(rect?.height) }, !!covered);
  });
  on("shell:focus-site", fromShell, () => tabs.active()?.view.webContents.focus());
  on("shell:download", fromShell, (_e, type, id) => downloads.action(type, id));
  on("shell:find", fromShell, (_e, text, options) => {
    const wc = tabs.active()?.view.webContents;
    if (!wc) return;
    if (!text) return wc.stopFindInPage("clearSelection");
    wc.findInPage(String(text), { forward: options?.forward !== false, findNext: !!options?.first });
  });
  on("shell:setting", fromShell, (_e, key, value) => {
    const types = { notifications: "boolean", closeToTray: "boolean", startWithWindows: "boolean", askWhereToSave: "boolean", autoInstallApk: "boolean" };
    if (typeof value !== types[key]) return;
    settings.set({ [key]: value });
    if (key === "startWithWindows") applyLoginItem();
    sendSettings();
  });
  on("shell:android", fromShell, (_e, type) => {
    if (type === "pick") android.pickAndInstall();
    else if (type === "engine") android.installEngine();
    else if (type === "settings") android.openSettings();
    else if (type === "refresh") android.refresh();
  });
  on("shell:badge", fromShell, (_e, dataUrl, label) => {
    const image = typeof dataUrl === "string" && dataUrl.startsWith("data:image/png") ? nativeImage.createFromDataURL(dataUrl) : null;
    window.setOverlayIcon(image, String(label || ""));
  });
  ipcMain.handle("shell:snapshot", (e) => (fromShell(e) ? tabs.snapshot() : null));
  ipcMain.handle("shell:choose-folder", async (e) => {
    if (!fromShell(e)) return;
    const result = await dialog.showOpenDialog(window, {
      title: "תיקיית ההורדות",
      defaultPath: settings.get().downloadDir || app.getPath("downloads"),
      properties: ["openDirectory", "createDirectory"]
    });
    if (!result.canceled) settings.set({ downloadDir: result.filePaths[0] });
    sendSettings();
  });
  ipcMain.handle("shell:clear-cache", async (e) => {
    if (!fromShell(e)) return;
    const ses = session.fromPartition(PARTITION);
    await ses.clearCache();
    await ses.clearStorageData({ storages: ["serviceworkers", "cachestorage", "shadercache"] });
    tabs.active()?.view.webContents.reloadIgnoringCache();
  });

  on("site:theme", fromSite, (e, next) => next && tabs.onTheme(e.sender, next));
  on("site:share", fromSite, (_e, text) => {
    if (typeof text !== "string" || !text) return;
    require("electron").clipboard.writeText(text.slice(0, 5000));
    send("app:command", { type: "toast", text: "הקישור הועתק" });
  });
  on("site:account", fromSite, (_e, next) => {
    if (!next || typeof next !== "object") return;
    const text = (v) => (typeof v === "string" ? v.slice(0, 60) : "");
    account = {
      known: true,
      loggedIn: !!next.loggedIn,
      name: text(next.name),
      admin: !!next.admin,
      moderator: !!next.moderator,
      light: !!next.light,
      accent: text(next.accent),
      english: !!next.english
    };
    send("app:account", account);
  });
  on("shell:site-action", fromShell, (_e, type, value) => {
    const wc = tabs.active()?.view.webContents;
    if (wc && urls.isSite(wc.getURL()) && ["logout", "theme", "language", "accent"].includes(type)) {
      wc.send("site:action", type, String(value || ""));
    }
  });
  on("site:mouse-nav", fromSite, (_e, direction) => command(direction === "back" ? "back" : "forward"));
}

async function start() {
  const dir = app.getPath("userData");
  settings = createStore(path.join(dir, "settings.json"), {
    notifications: true,
    closeToTray: true,
    startWithWindows: false,
    askWhereToSave: false,
    autoInstallApk: false,
    downloadDir: "",
    zoom: 1
  });
  state = createStore(path.join(dir, "state.json"), {});
  const downloadStore = createStore(path.join(dir, "downloads.json"), []);

  if (app.isPackaged) app.setAsDefaultProtocolClient(urls.PROTOCOL);
  const ses = setUpSession();
  // חייב לקרות לפני טעינת הדף הראשון
  await setIdentity(ses);
  setInterval(() => setIdentity(ses).catch(() => {}), 12 * 60 * 60_000);

  android = createAndroid({ getWindow: () => window, onChange: (status) => send("app:android", status) });
  downloads = createDownloads({
    installApk: (file) => android.installApk(file),
    session: ses,
    store: downloadStore,
    settings,
    getWindow: () => window,
    onChange: (list, event) => send("app:downloads", { list, started: event?.started?.name })
  });
  watcher = createWatcher({
    session: ses,
    state,
    settings,
    openPath,
    onChange: (info) => {
      send("app:watch", info);
      tray?.setToolTip(info.notifications || info.messages
        ? `עוגן פליי - ${info.notifications} התראות, ${info.messages} הודעות`
        : "עוגן פליי");
    }
  });
  updater = createUpdater({
    onChange: (status) => send("app:update", status),
    canInstallSilently: () => !!window && !window.isVisible() && downloads.activeCount() === 0,
    beforeInstall: (silent) => {
      quitting = true;
      if (silent) state.set({ startHiddenOnce: true });
      settings.flush();
      state.flush();
      downloadStore.flush();
    }
  });

  const hidden = process.argv.includes("--hidden") || !!state.get().startHiddenOnce;
  state.set({ startHiddenOnce: false });
  createWindow(hidden && !pendingLink);
  tabs = createTabs({
    window,
    session: ses,
    settings,
    onChange: (s) => send("app:tabs", s),
    onShortcut,
    onTheme: applyTheme,
    onFind: (r) => send("app:find", { current: r.activeMatchOrdinal, total: r.matches })
  });
  setUpIpc();
  createTray();
  applyLoginItem();

  tabs.create((pendingLink && urls.fromDeepLink(pendingLink)) || urls.BASE + "/");
  pendingLink = null;
  if (pendingApk) {
    const apk = pendingApk;
    pendingApk = null;
    showWindow();
    android.installApk(apk);
  }

  // אחרי התחברות/התנתקות מעדכנים מיד את המונים
  let authTimer = null;
  ses.cookies.on("changed", (_e, cookie) => {
    if (!cookie.name.startsWith("sb-ogenplay-auth-token")) return;
    clearTimeout(authTimer);
    authTimer = setTimeout(() => watcher.check(true), 2000);
  });

  watcher.start();
  updater.start();
  // ספירת התקנות - רק מהתוכנה המותקנת, לא מהרצת פיתוח
  if (app.isPackaged) {
    createReporter({
      state,
      version: app.getVersion(),
      url: `${urls.BASE}/api/app-install`,
      send: (url, options) => ses.fetch(url, options)
    }).start();
  }

  app.on("before-quit", () => {
    quitting = true;
    settings.flush();
    state.flush();
    downloadStore.flush();
    ses.cookies.flushStore().catch(() => {});
  });

  if (!app.isPackaged && process.env.OGEN_SMOKE) require("../../test/smoke")({ window, tabs, ses, updater, command, send });
}

app.on("window-all-closed", () => app.quit());
// קישור ogenplay:// במערכות שמעבירות אותו כאירוע
app.on("open-url", (e, url) => {
  e.preventDefault();
  handleDeepLink(url);
});
